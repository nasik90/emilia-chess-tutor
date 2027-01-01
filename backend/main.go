package main

import (
	"context"
	"crypto/subtle"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var schema string

//go:embed lessons.json
var course []byte

type Exercise struct {
	ID       string   `json:"id"`
	Skill    string   `json:"skill"`
	FEN      string   `json:"fen"`
	Last     string   `json:"last"`
	Question string   `json:"question"`
	Choices  []string `json:"choices"`
	Hint     string   `json:"hint"`
	Goal     string   `json:"goal"`
}

type Solution struct {
	Answer int      `json:"answer"`
	Moves  []string `json:"moves"`
	Line   []string `json:"line"`
	Why    string   `json:"why"`
}

type Lesson struct {
	Exercise
	Solution
}

type Server struct {
	db        *pgxpool.Pool
	lessons   map[string]Lesson
	exercises []Exercise
	tutor     *Tutor
	password  string
}

func newServer(db *pgxpool.Pool) (*Server, error) {
	var lessons []Lesson
	if err := json.Unmarshal(course, &lessons); err != nil {
		return nil, err
	}
	s := &Server{db: db, lessons: map[string]Lesson{}, password: os.Getenv("TUTOR_PASSWORD")}
	for _, l := range lessons {
		if _, ok := s.lessons[l.ID]; ok {
			return nil, fmt.Errorf("duplicate lesson %s", l.ID)
		}
		s.lessons[l.ID] = l
		s.exercises = append(s.exercises, l.Exercise)
	}
	t, err := newTutor()
	if err != nil {
		return nil, err
	}
	s.tutor = t
	return s, nil
}

func respond(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(data); err != nil {
		log.Print("cannot write response")
	}
}

func fail(w http.ResponseWriter, code int, msg string) {
	respond(w, code, map[string]string{"error": msg})
}

func decode(w http.ResponseWriter, r *http.Request, target any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<10))
	d.DisallowUnknownFields()
	if d.Decode(target) != nil || d.Decode(&struct{}{}) != io.EOF {
		fail(w, 400, "Не удалось прочитать данные.")
		return false
	}
	return true
}

func dbFail(w http.ResponseWriter, err error) {
	// Don't print submitted text, moves or DSNs in the logs.
	log.Printf("storage error (%T)", err)
	fail(w, 503, "Не удалось связаться с базой. Попробуй ещё раз.")
}

func (s *Server) routes(web string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/course", func(w http.ResponseWriter, _ *http.Request) {
		respond(w, 200, map[string]any{"lessons": s.exercises, "ai": s.tutor != nil})
	})
	mux.HandleFunc("GET /api/attempts", s.history)
	mux.HandleFunc("POST /api/attempts", s.submit)
	mux.HandleFunc("GET /api/games", s.games)
	mux.HandleFunc("POST /api/games", s.saveGame)
	mux.HandleFunc("DELETE /api/games/{id}", s.deleteGame)
	mux.HandleFunc("POST /api/coach", s.coach)
	mux.HandleFunc("GET /api/", func(w http.ResponseWriter, _ *http.Request) { fail(w, 404, "Такой страницы нет.") })
	mux.Handle("GET /", http.FileServer(http.Dir(web)))
	safe := http.NewCrossOriginProtection().Handler(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; font-src 'self' data:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'")
		if r.URL.Path == "/healthz" && (r.Method == "GET" || r.Method == "HEAD") {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			defer cancel()
			if err := s.db.Ping(ctx); err != nil {
				dbFail(w, err)
				return
			}
			respond(w, 200, map[string]bool{"ok": true})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		if s.password != "" {
			user, pw, ok := r.BasicAuth()
			if !ok || user != "family" || subtle.ConstantTimeCompare([]byte(pw), []byte(s.password)) != 1 {
				w.Header().Set("WWW-Authenticate", `Basic realm="Chess Tutor", charset="UTF-8"`)
				fail(w, 401, "Нужен семейный пароль.")
				return
			}
		} else {
			host, _, err := net.SplitHostPort(r.Host)
			if err != nil {
				host = strings.Trim(r.Host, "[]")
			}
			if !slices.Contains([]string{"localhost", "127.0.0.1", "::1"}, host) {
				fail(w, 403, "Настройте семейный пароль для удалённого доступа.")
				return
			}
		}
		if (r.Method == "POST" || r.Method == "DELETE") && r.Header.Get("X-Chess-Tutor") != "1" {
			fail(w, 403, "Открой приложение в браузере.")
			return
		}
		safe.ServeHTTP(w, r)
	})
}

func openDB(ctx context.Context) (*pgxpool.Pool, error) {
	// Both DATABASE_URL and libpq PG* variables are supported.
	cfg, err := pgxpool.ParseConfig(os.Getenv("DATABASE_URL"))
	if err != nil {
		return nil, errors.New("invalid database configuration")
	}
	cfg.MaxConns = 5
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	tx, err := db.Begin(ctx)
	if err != nil {
		db.Close()
		return nil, err
	}

	if _, err = tx.Exec(ctx, "SELECT pg_advisory_xact_lock(507741)"); err == nil {
		_, err = tx.Exec(ctx, schema)
	}
	if err == nil {
		err = tx.Commit(ctx)
	}
	if err != nil {
		tx.Rollback(ctx)
		db.Close()
		return nil, err
	}
	return db, nil
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	startup, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	db, err := openDB(startup)
	if err != nil {
		log.Fatalf("PostgreSQL unavailable or migration failed (%T)", err)
	}
	defer db.Close()
	s, err := newServer(db)
	if err != nil {
		log.Fatal(err)
	}
	web := os.Getenv("WEB_DIR")
	if web == "" {
		web = "../frontend/dist"
	}
	addr := os.Getenv("LISTEN")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	srv := &http.Server{Addr: addr, Handler: s.routes(web), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 65 * time.Second, IdleTimeout: 60 * time.Second}
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		shutdown, done := context.WithTimeout(context.Background(), 10*time.Second)
		defer done()
		srv.Shutdown(shutdown)
	}()
	log.Printf("Chess Tutor listening on %s (AI enabled: %t)", addr, s.tutor != nil)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	<-stopped
}

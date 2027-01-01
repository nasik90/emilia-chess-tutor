package main

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/corentings/chess/v2"
	"github.com/jackc/pgx/v5"
)

var idPattern = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
var movePattern = regexp.MustCompile(`^[a-h][1-8][a-h][1-8][qrbn]?$`)

type Submission struct {
	ID         string `json:"id"`
	Lesson     string `json:"lesson"`
	Answer     *int   `json:"answer"`
	Move       string `json:"move"`
	Prediction string `json:"prediction"`
	Note       string `json:"note"`
	Hinted     bool   `json:"hinted"`
	Seconds    int    `json:"seconds"`
}

type Attempt struct {
	Submission
	IdeaOK bool      `json:"ideaOK"`
	MoveOK bool      `json:"moveOK"`
	At     time.Time `json:"at"`
}

type Review struct {
	Attempt  Attempt  `json:"attempt"`
	Solution Solution `json:"solution"`
}

func legal(g *chess.Game, m string) bool {
	return movePattern.MatchString(m) && g.Outcome() == chess.NoOutcome && g.PushNotationMove(m, chess.UCINotation{}, nil) == nil
}

func (s *Server) grade(sub Submission) (Review, bool) {
	l, ok := s.lessons[sub.Lesson]
	if !ok || !idPattern.MatchString(sub.ID) || sub.Answer == nil || *sub.Answer < 0 || *sub.Answer >= len(l.Choices) ||
		sub.Seconds < 0 || sub.Seconds > 86400 || utf8.RuneCountInString(sub.Note) > 600 || strings.ContainsRune(sub.Note, 0) {
		return Review{}, false
	}
	fen, err := chess.FEN(l.FEN)
	if err != nil {
		return Review{}, false
	}
	game := chess.NewGame(fen)
	if !legal(game, sub.Move) || (sub.Prediction != "" && !legal(game, sub.Prediction)) {
		return Review{}, false
	}
	a := Attempt{Submission: sub, IdeaOK: *sub.Answer == l.Answer, MoveOK: slices.Contains(l.Moves, sub.Move)}
	return Review{a, l.Solution}, true
}

func (s *Server) submit(w http.ResponseWriter, r *http.Request) {
	var sub Submission
	if !decode(w, r, &sub) {
		return
	}
	rev, ok := s.grade(sub)
	if !ok {
		fail(w, 400, "Проверь ход и ответ на вопрос.")
		return
	}
	a := &rev.Attempt
	// A retried HTTP request is the same attempt, even if its first response was lost.
	err := s.db.QueryRow(r.Context(), `INSERT INTO attempts AS a(id,lesson,answer,move,prediction,note,hinted,seconds,idea_ok,move_ok)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(id) DO UPDATE SET id=a.id WHERE
 (a.lesson,a.answer,a.move,a.prediction,a.note,a.hinted,a.seconds) =
 (excluded.lesson,excluded.answer,excluded.move,excluded.prediction,excluded.note,excluded.hinted,excluded.seconds)
 RETURNING played_at`, a.ID, a.Lesson, *a.Answer, a.Move, a.Prediction, a.Note, a.Hinted, a.Seconds, a.IdeaOK, a.MoveOK).Scan(&a.At)
	if errors.Is(err, pgx.ErrNoRows) {
		fail(w, 409, "Попытка с таким номером уже записана.")
		return
	}
	if err != nil {
		dbFail(w, err)
		return
	}
	respond(w, 200, rev)
}

func scanAttempt(row pgx.Row) (Attempt, error) {
	var a Attempt
	var ans int
	err := row.Scan(&a.ID, &a.Lesson, &ans, &a.Move, &a.Prediction, &a.Note, &a.Hinted, &a.Seconds, &a.IdeaOK, &a.MoveOK, &a.At)
	a.Answer = &ans
	return a, err
}

const attemptQuery = `SELECT id::text,lesson,answer,move,prediction,note,hinted,seconds,idea_ok,move_ok,played_at FROM attempts`

func (s *Server) attempt(ctx context.Context, id string) (Attempt, error) {
	return scanAttempt(s.db.QueryRow(ctx, attemptQuery+" WHERE id=$1", id))
}

func (s *Server) history(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), attemptQuery+" ORDER BY played_at,id")
	if err != nil {
		dbFail(w, err)
		return
	}
	defer rows.Close()
	data := []Attempt{}
	for rows.Next() {
		a, err := scanAttempt(rows)
		if err != nil {
			dbFail(w, err)
			return
		}
		data = append(data, a)
	}
	if rows.Err() != nil {
		dbFail(w, rows.Err())
		return
	}
	respond(w, 200, data)
}

type Game struct {
	ID    string   `json:"id"`
	Title string   `json:"title"`
	Side  string   `json:"side"`
	Moves []string `json:"moves"`
}

func (g Game) valid() bool {
	if !idPattern.MatchString(g.ID) || g.Title == "" || utf8.RuneCountInString(g.Title) > 80 || strings.ContainsRune(g.Title, 0) ||
		(g.Side != "w" && g.Side != "b") || len(g.Moves) < 1 || len(g.Moves) > 600 {
		return false
	}
	game := chess.NewGame()
	for _, m := range g.Moves {
		if !legal(game, m) {
			return false
		}
	}
	return true
}

func (s *Server) games(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), `SELECT id::text,title,side,moves FROM games ORDER BY added_at DESC`)
	if err != nil {
		dbFail(w, err)
		return
	}
	defer rows.Close()
	data := []Game{}
	for rows.Next() {
		var g Game
		if err := rows.Scan(&g.ID, &g.Title, &g.Side, &g.Moves); err != nil {
			dbFail(w, err)
			return
		}
		data = append(data, g)
	}
	if rows.Err() != nil {
		dbFail(w, rows.Err())
		return
	}
	respond(w, 200, data)
}

func (s *Server) saveGame(w http.ResponseWriter, r *http.Request) {
	var g Game
	if !decode(w, r, &g) {
		return
	}
	g.Title = strings.TrimSpace(g.Title)
	if !g.valid() {
		fail(w, 400, "Проверь название и запись партии.")
		return
	}
	tag, err := s.db.Exec(r.Context(), `INSERT INTO games(id,title,side,moves) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, g.ID, g.Title, g.Side, g.Moves)
	if err != nil {
		dbFail(w, err)
		return
	}
	if tag.RowsAffected() != 1 {
		fail(w, 409, "Партия уже добавлена.")
		return
	}
	respond(w, 201, g)
}

func (s *Server) deleteGame(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !idPattern.MatchString(id) {
		fail(w, 400, "Неверный номер партии.")
		return
	}
	if _, err := s.db.Exec(r.Context(), `DELETE FROM games WHERE id=$1`, id); err != nil {
		dbFail(w, err)
		return
	}
	w.WriteHeader(204)
}

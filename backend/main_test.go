package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/corentings/chess/v2"
)

const sampleID = "9e506df7-6862-4c54-880d-287bd42bfabc"

func testApp(t *testing.T) *Server {
	t.Helper()
	t.Setenv("COACH_BASE_URL", "")
	t.Setenv("TUTOR_PASSWORD", "")
	s, err := newServer(nil)
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestLessonBank(t *testing.T) {
	s := testApp(t)
	if len(s.lessons) != 30 {
		t.Fatal("unexpected lesson count")
	}
	for _, q := range s.exercises {
		t.Run(q.ID, func(t *testing.T) {
			l := s.lessons[q.ID]
			if len(l.Choices) != 3 || l.Answer < 0 || l.Answer > 2 || l.Moves[0] != l.Line[0] {
				t.Fatal("bad solution")
			}
			f, err := chess.FEN(q.FEN)
			if err != nil {
				t.Fatal(err)
			}
			b := chess.NewGame(f)
			for _, m := range l.Line {
				if !legal(b, m) {
					t.Fatalf("invalid example %s at %s", m, b.FEN())
				}
			}
			for _, m := range l.Moves {
				a, ok := s.grade(Submission{ID: sampleID, Lesson: l.ID, Answer: &l.Answer, Move: m})
				if !ok || !a.Attempt.IdeaOK || !a.Attempt.MoveOK {
					t.Fatal("expected correct solution", m)
				}
			}
		})
	}
}

func TestChecksMovesAndIdeaIndependently(t *testing.T) {
	s := testApp(t)
	answer := 0
	sub := Submission{ID: sampleID, Lesson: "step-01", Answer: &answer, Move: "g1f3"}
	r, ok := s.grade(sub)
	if !ok || r.Attempt.IdeaOK || !r.Attempt.MoveOK {
		t.Fatal("wrong scoring")
	}
	sub.Prediction = "e2e4"
	if _, ok := s.grade(sub); ok {
		t.Fatal("illegal prediction")
	}
	sub.Prediction = ""
	for _, m := range []string{"e2e4", "f6f2", "g1g1", "f1f8", "a9a8", "g1f3q", ""} {
		sub.Move = m
		if _, ok := s.grade(sub); ok {
			t.Errorf("accepted illegal move %q", m)
		}
	}
}

func call(h http.Handler, method, path, body string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://localhost/api/"+path, strings.NewReader(body))
	r.Header.Set("X-Chess-Tutor", "1")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func TestBoundary(t *testing.T) {
	s := testApp(t)
	h := s.routes(t.TempDir())
	w := call(h, "GET", "course", "")
	if w.Code != 200 || strings.Contains(w.Body.String(), "g1f3") || strings.Contains(w.Body.String(), "answer") {
		t.Fatal("course should not disclose the key")
	}
	r := httptest.NewRequest("POST", "http://localhost/api/attempts", nil)
	r.Header.Set("Origin", "https://invalid.example")
	r.Header.Set("X-Chess-Tutor", "1")
	out := httptest.NewRecorder()
	h.ServeHTTP(out, r)
	if out.Code != 403 {
		t.Fatalf("origin protection returned %d", out.Code)
	}
	s.password = "test"
	if call(h, "GET", "course", "").Code != 401 {
		t.Fatal("password not enforced")
	}
}

func TestDB(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL to use a test database")
	}
	t.Setenv("DATABASE_URL", url)
	s := testApp(t)
	ctx := context.Background()
	db, err := openDB(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	s.db = db
	var id string
	if err := db.QueryRow(ctx, "SELECT gen_random_uuid()::text").Scan(&id); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, "DELETE FROM attempts WHERE id=$1", id)
	defer db.Exec(ctx, "DELETE FROM games WHERE id=$1", id)
	h := s.routes(t.TempDir())
	data := fmt.Sprintf(`{"id":"%s","lesson":"step-01","move":"g1f3","prediction":"g8e7","answer":1,"seconds":14,"note":"Тест"}`, id)
	for range 2 {
		w := call(h, "POST", "attempts", data)
		if w.Code != 200 || !strings.Contains(w.Body.String(), `"moveOK":true`) {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	if w := call(h, "POST", "attempts", strings.Replace(data, "g1f3", "d2d3", 1)); w.Code != 409 {
		t.Fatalf("duplicate request changed score: %d", w.Code)
	}
	if w := call(h, "GET", "attempts", ""); w.Code != 200 || strings.Count(w.Body.String(), id) != 1 {
		t.Fatal("attempt history error", w.Body.String())
	}
	g := fmt.Sprintf(`{"id":"%s","title":"Test","side":"b","moves":["e2e4","e7e5"]}`, id)
	if call(h, "POST", "games", strings.Replace(g, "e7e5", "e7e2", 1)).Code != 400 {
		t.Fatal("invalid game")
	}
	if call(h, "POST", "games", g).Code != 201 || !strings.Contains(call(h, "GET", "games", "").Body.String(), id) || call(h, "DELETE", "games/"+id, "").Code != 204 {
		t.Fatal("game lifecycle")
	}
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Messages []message `json:"messages"`
		}
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil || len(in.Messages) != 2 || strings.Contains(in.Messages[0].Content, "Тест") {
			t.Error("wrong context")
		}
		fmt.Fprint(w, `{"choices":[{"message":{"content":"Проверим коня."}}]}`)
	}))
	defer mock.Close()
	t.Setenv("COACH_BASE_URL", mock.URL+"/v1")
	t.Setenv("COACH_MODEL", "mock")
	s.tutor, err = newTutor()
	if err != nil {
		t.Fatal(err)
	}
	if w := call(h, "POST", "coach", fmt.Sprintf(`{"id":"%s","questions":["Почему?"]}`, id)); w.Code != 200 || !strings.Contains(w.Body.String(), "коня") {
		t.Fatal("tutor chat", w.Body.String())
	}
}

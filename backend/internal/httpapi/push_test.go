package httpapi

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/categories"
	"github.com/kcalixto/casinha/backend/internal/occurrences"
	"github.com/kcalixto/casinha/backend/internal/push"
	"github.com/kcalixto/casinha/backend/internal/tasks"
	"github.com/kcalixto/casinha/backend/internal/users"
)

type notified struct {
	creator users.User
	title   string
}

type fakeNotifier struct {
	mu    sync.Mutex
	calls []notified
}

func (f *fakeNotifier) TaskCreated(_ context.Context, creator users.User, title string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, notified{creator, title})
}

func newPushEnv(t *testing.T) (*tasksEnv, *push.MemoryRepository, *fakeNotifier) {
	t.Helper()
	a := auth.New(auth.Config{Passwords: map[string]string{"user-a": "senha-a", "user-b": "senha-b"}, Secret: []byte("segredo")})
	repo := tasks.NewMemoryRepository()
	subs := push.NewMemoryRepository()
	notifier := &fakeNotifier{}
	now := fixedNow
	env := &tasksEnv{repo: repo, clock: &now, auth: map[string]string{}}
	env.h = NewRouter(Deps{
		Auth:        a,
		Users:       users.NewMemoryRepository(userA, userB),
		Tasks:       repo,
		Occurrences: occurrences.NewMemoryStore(repo),
		Categories:  categories.NewMemoryRepository(categories.Category{ID: "cat-1"}),
		Push:        subs,
		Notifier:    notifier,
		Now:         func() time.Time { return *env.clock },
		NewID:       func() string { return "task-1" },
	})
	for _, alias := range []string{"user-a", "user-b"} {
		tok, _ := a.Issue(alias)
		env.auth[alias] = "Bearer " + tok
	}
	return env, subs, notifier
}

const subBody = `{"endpoint":"https://push.example/abc","keys":{"p256dh":"BP-key","auth":"auth-key"},"expirationTime":null}`

func TestPushSubscribe(t *testing.T) {
	env, subs, _ := newPushEnv(t)
	for _, r := range [][2]string{{"POST", "/push/subscriptions"}, {"DELETE", "/push/subscriptions"}} {
		if w := do(env.h, r[0], r[1], subBody, nil); w.Code != 401 {
			t.Errorf("%s sem login: %d", r[0], w.Code)
		}
	}
	if code, _ := env.do("POST", "/push/subscriptions", subBody, "user-a"); code != 204 {
		t.Fatalf("subscribe: %d", code)
	}
	all, _ := subs.List(context.Background())
	if len(all) != 1 || all[0].Endpoint != "https://push.example/abc" || all[0].User != "user-a" ||
		all[0].P256dh != "BP-key" || all[0].Auth != "auth-key" || all[0].CreatedAt != "2026-12-15T22:30:00-03:00" {
		t.Fatalf("inscrição = %+v", all)
	}
	// o mesmo aparelho, agora com o outro alias, troca de dono
	env.do("POST", "/push/subscriptions", subBody, "user-b")
	if all, _ := subs.List(context.Background()); len(all) != 1 || all[0].User != "user-b" {
		t.Fatalf("troca de dono: %+v", all)
	}

	for _, body := range []string{
		``, `{}`, `{"endpoint":"https://push.example/abc","keys":{"p256dh":"x"}}`,
		`{"endpoint":"http://push.example/abc","keys":{"p256dh":"x","auth":"y"}}`,
		`{"endpoint":"https://push.example/abc","keys":{"auth":"y"}}`,
	} {
		if code, b := env.do("POST", "/push/subscriptions", body, "user-a"); code != 400 || b["error"] == nil {
			t.Errorf("%q: %d %v", body, code, b)
		}
	}

	if code, _ := env.do("DELETE", "/push/subscriptions", `{"endpoint":"https://push.example/abc"}`, "user-a"); code != 204 {
		t.Fatalf("unsubscribe: %d", code)
	}
	if all, _ := subs.List(context.Background()); len(all) != 0 {
		t.Fatalf("sobrou %+v", all)
	}
	if code, _ := env.do("DELETE", "/push/subscriptions", `{"endpoint":"https://push.example/abc"}`, "user-a"); code != 204 {
		t.Fatalf("apagar de novo: %d", code)
	}
	if code, _ := env.do("DELETE", "/push/subscriptions", `{}`, "user-a"); code != 400 {
		t.Fatalf("sem endpoint: %d", code)
	}
}

func TestCreateTaskNotifies(t *testing.T) {
	env, _, notifier := newPushEnv(t)
	if code, _ := env.do("POST", "/tasks", weeklyBody, "user-b"); code != 201 {
		t.Fatalf("criar: %d", code)
	}
	if len(notifier.calls) != 1 || notifier.calls[0].creator.ID != "user-b" || notifier.calls[0].creator.Name != userB.Name ||
		notifier.calls[0].title != "Lavar a louça" {
		t.Fatalf("avisos = %+v", notifier.calls)
	}
	// editar não avisa
	env.do("PUT", "/tasks/task-1", weeklyBody, "user-b")
	if len(notifier.calls) != 1 {
		t.Fatalf("editar avisou: %+v", notifier.calls)
	}
	// tarefa inválida não avisa
	env.do("POST", "/tasks", `{}`, "user-b")
	if len(notifier.calls) != 1 {
		t.Fatalf("inválida avisou: %+v", notifier.calls)
	}
}

func TestCreateUnplannedDoesNotNotify(t *testing.T) {
	env, _, notifier := newPushEnv(t) // o relógio está em 15/12
	body := `{"title":"Lavar o tapete","date":"2026-12-15","duration":40,"effort":"heavy","assignee":"user-b","category_id":"cat-1"}`
	if code, res := env.do("POST", "/unplanned", body, "user-a"); code != 201 {
		t.Fatalf("criar: %d %v", code, res)
	}
	if len(notifier.calls) != 0 {
		t.Fatalf("avisou: %+v", notifier.calls)
	}
}

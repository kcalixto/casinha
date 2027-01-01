package httpapi

import (
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/categories"
	"github.com/kcalixto/casinha/backend/internal/occurrences"
	"github.com/kcalixto/casinha/backend/internal/tasks"
	"github.com/kcalixto/casinha/backend/internal/users"
)

// 01:30 UTC de 16/12 ainda é 15/12 em São Paulo.
var fixedNow = time.Date(2026, 12, 16, 1, 30, 0, 0, time.UTC)

type tasksEnv struct {
	h     http.Handler
	repo  *tasks.MemoryRepository
	store *occurrences.MemoryStore
	cats  *categories.MemoryRepository
	clock *time.Time
	auth  map[string]string // alias → header Authorization
}

func newTasksEnv(t *testing.T) *tasksEnv {
	t.Helper()
	a := auth.New(auth.Config{
		Passwords: map[string]string{"user-a": "senha-a", "user-b": "senha-b"},
		Secret:    []byte("segredo"),
	})
	repo := tasks.NewMemoryRepository()
	now := fixedNow
	env := &tasksEnv{repo: repo, store: occurrences.NewMemoryStore(repo), clock: &now, auth: map[string]string{},
		cats: categories.NewMemoryRepository(
			categories.Category{ID: "cat-1", Input: categories.Input{Name: "Cozinha", Color: "#2F9E6E", Icon: "chef-hat"}},
			categories.Category{ID: "cat-2", Input: categories.Input{Name: "Sala", Color: "#4F7CD9", Icon: "sofa"}},
		)}
	ids := 0
	env.h = NewRouter(Deps{
		Auth:        a,
		Users:       users.NewMemoryRepository(userA, userB),
		Tasks:       repo,
		Occurrences: env.store,
		Categories:  env.cats,
		Now:         func() time.Time { return *env.clock },
		NewID:       func() string { ids++; return "task-" + string(rune('0'+ids)) },
	})
	for _, alias := range []string{"user-a", "user-b"} {
		tok, _ := a.Issue(alias)
		env.auth[alias] = "Bearer " + tok
	}
	return env
}

func (e *tasksEnv) do(method, path, body, alias string) (int, map[string]any) {
	w := do(e.h, method, path, body, map[string]string{"Authorization": e.auth[alias]})
	var out map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &out)
	return w.Code, out
}

const weeklyBody = `{"title":"  Lavar a louça ","expected_duration":20,"effort":"light","freq":"weekly",
	"interval":1,"repeat_from":"due","weekdays":[4,1],"assignee_mode":"alternating","assignee":"user-b","category_id":"cat-1"}`

func TestUsersList(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("GET", "/users", "", "user-a")
	if code != 200 {
		t.Fatalf("status = %d", code)
	}
	us := body["users"].([]any)
	if len(us) != 2 || us[0].(map[string]any)["id"] != "user-a" || us[1].(map[string]any)["color_bg"] != "#FBE6DE" {
		t.Fatalf("users = %v", us)
	}
}

func TestTasksRequireAuth(t *testing.T) {
	env := newTasksEnv(t)
	for _, r := range [][2]string{{"GET", "/users"}, {"GET", "/tasks"}, {"POST", "/tasks"}, {"GET", "/tasks/x"}, {"GET", "/tasks/x/next"}, {"PUT", "/tasks/x"}, {"DELETE", "/tasks/x"}} {
		if w := do(env.h, r[0], r[1], "", nil); w.Code != 401 {
			t.Errorf("%s %s sem token: status = %d", r[0], r[1], w.Code)
		}
	}
}

func TestCreateTask(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("POST", "/tasks", weeklyBody, "user-a")
	if code != 201 {
		t.Fatalf("status = %d, body %v", code, body)
	}
	task := body["task"].(map[string]any)
	want := map[string]any{
		"id": "task-1", "title": "Lavar a louça", "start_date": "2026-12-15", "created_by": "user-a",
		"created_at": "2026-12-15T22:30:00-03:00", "updated_at": "2026-12-15T22:30:00-03:00",
		"assignee": "user-b", "expected_duration": float64(20),
	}
	for k, v := range want {
		if task[k] != v {
			t.Errorf("%s = %v, quer %v", k, task[k], v)
		}
	}
	if wd := task["weekdays"].([]any); len(wd) != 2 || wd[0] != float64(1) {
		t.Errorf("weekdays = %v", wd)
	}
	if _, has := task["deleted_at"]; has {
		t.Error("deleted_at não deveria aparecer")
	}
	if got := env.repo.Raw("task-1"); got.Title != "Lavar a louça" {
		t.Errorf("não gravou: %+v", got)
	}
}

func TestCreateTaskInvalid(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("POST", "/tasks", `{"title":"","expected_duration":121,"effort":"light","freq":"daily",
		"interval":1,"repeat_from":"due","assignee_mode":"fixed","assignee":"user-z"}`, "user-a")
	if code != 400 {
		t.Fatalf("status = %d", code)
	}
	fields := body["fields"].(map[string]any)
	for _, f := range []string{"title", "expected_duration", "assignee", "category_id"} {
		if fields[f] == nil {
			t.Errorf("faltou erro em %s: %v", f, fields)
		}
	}
	if code, _ := env.do("POST", "/tasks", `lixo`, "user-a"); code != 400 {
		t.Errorf("JSON inválido: status = %d", code)
	}
}

func TestTaskNext(t *testing.T) {
	env := newTasksEnv(t) // 15/12/2026, terça
	env.do("POST", "/tasks", weeklyBody, "user-a")
	code, body := env.do("GET", "/tasks/task-1/next", "", "user-a")
	want := map[string]any{"due_date": "2026-12-17", "assignee": "user-b", "overdue": false}
	if code != 200 || !maps.Equal(body, want) {
		t.Fatalf("status = %d, body %v, quer %v", code, body, want)
	}
	env.do("DELETE", "/tasks/task-1", "", "user-a")
	for _, id := range []string{"task-1", "task-9"} {
		if code, body := env.do("GET", "/tasks/"+id+"/next", "", "user-a"); code != 404 || body["error"] != "tarefa não encontrada" {
			t.Errorf("%s: status = %d, body %v", id, code, body)
		}
	}
}

func TestListGetTasks(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	env.do("POST", "/tasks", strings.Replace(weeklyBody, "Lavar a louça", "Tirar o lixo", 1), "user-b")

	code, body := env.do("GET", "/tasks", "", "user-b")
	if code != 200 || len(body["tasks"].([]any)) != 2 {
		t.Fatalf("GET /tasks = %d %v", code, body)
	}
	code, body = env.do("GET", "/tasks/task-2", "", "user-a")
	if code != 200 || body["task"].(map[string]any)["title"] != "Tirar o lixo" {
		t.Fatalf("GET /tasks/task-2 = %d %v", code, body)
	}
	if code, _ := env.do("GET", "/tasks/nao-existe", "", "user-a"); code != 404 {
		t.Fatalf("inexistente: status = %d", code)
	}
}

func TestListTasksEmptyIsArray(t *testing.T) {
	env := newTasksEnv(t)
	w := do(env.h, "GET", "/tasks", "", map[string]string{"Authorization": env.auth["user-a"]})
	if !strings.Contains(w.Body.String(), `"tasks":[]`) {
		t.Fatalf("lista vazia deve ser [], veio %s", w.Body)
	}
}

func TestUpdateTask(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	*env.clock = fixedNow.Add(48 * time.Hour)

	code, body := env.do("PUT", "/tasks/task-1", `{"title":"Louça","expected_duration":7,"effort":"heavy","freq":"monthly",
		"interval":2,"repeat_from":"due","month_day":31,"assignee_mode":"fixed","assignee":"user-a","category_id":"cat-2"}`, "user-b")
	if code != 200 {
		t.Fatalf("status = %d %v", code, body)
	}
	got := env.repo.Raw("task-1")
	if got.Title != "Louça" || got.Freq != "monthly" || got.MonthDay != 31 || len(got.Weekdays) != 0 || got.ExpectedDuration != 7 {
		t.Errorf("campos editáveis não trocaram: %+v", got)
	}
	if got.StartDate != "2026-12-15" || got.CreatedBy != "user-a" || got.CreatedAt != "2026-12-15T22:30:00-03:00" {
		t.Errorf("PUT mudou campos fixos: %+v", got)
	}
	if got.UpdatedAt != "2026-12-17T22:30:00-03:00" {
		t.Errorf("updated_at = %q", got.UpdatedAt)
	}
	if code, _ := env.do("PUT", "/tasks/nao-existe", weeklyBody, "user-a"); code != 404 {
		t.Errorf("PUT inexistente: status = %d", code)
	}
	if code, _ := env.do("PUT", "/tasks/task-1", `{"title":""}`, "user-a"); code != 400 {
		t.Errorf("PUT inválido: status = %d", code)
	}
}

func TestDeleteTaskIsSoft(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	*env.clock = fixedNow.Add(time.Hour)

	w := do(env.h, "DELETE", "/tasks/task-1", "", map[string]string{"Authorization": env.auth["user-b"]})
	if w.Code != 204 {
		t.Fatalf("status = %d", w.Code)
	}
	raw := env.repo.Raw("task-1")
	if raw.ID != "task-1" || raw.DeletedAt != "2026-12-15T23:30:00-03:00" || raw.UpdatedAt != raw.DeletedAt {
		t.Fatalf("item bruto = %+v", raw)
	}
	if _, body := env.do("GET", "/tasks", "", "user-a"); len(body["tasks"].([]any)) != 0 {
		t.Errorf("excluída apareceu na lista: %v", body)
	}
	for _, m := range []string{"GET", "DELETE"} {
		if code, _ := env.do(m, "/tasks/task-1", "", "user-a"); code != 404 {
			t.Errorf("%s excluída: status = %d", m, code)
		}
	}
	if code, _ := env.do("PUT", "/tasks/task-1", weeklyBody, "user-a"); code != 404 {
		t.Errorf("PUT excluída: status = %d", code)
	}
}

func TestUpdateTaskVersionAndScheduleReset(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	if v := env.repo.Raw("task-1").Version; v != 1 {
		t.Fatalf("versão na criação = %d", v)
	}
	*env.clock = fixedNow.Add(72 * time.Hour) // 18/12 em SP

	// só título: não mexe na contagem
	env.do("PUT", "/tasks/task-1", strings.Replace(weeklyBody, "Lavar a louça", "Louça", 1), "user-a")
	got := env.repo.Raw("task-1")
	if got.Version != 2 || got.SettledThrough != "" || got.NextDue != "" {
		t.Fatalf("título mexeu na contagem: %+v", got)
	}

	// regra nova: recomeça a partir de hoje e não deixa desfazer o que veio antes
	raw := env.repo.Raw("task-1")
	raw.LastResolved = "2026-12-17"
	raw.Version++
	if err := env.repo.Update(context.Background(), raw, raw.Version-1); err != nil {
		t.Fatal(err)
	}
	env.do("PUT", "/tasks/task-1", strings.Replace(weeklyBody, `"weekdays":[4,1]`, `"weekdays":[5]`, 1), "user-a")
	got = env.repo.Raw("task-1")
	if got.Version != 4 || got.SettledThrough != "2026-12-17" || got.NextDue != "2026-12-18" || got.LastResolved != "" || got.RuleStart != "2026-12-18" {
		t.Fatalf("regra nova não recomeçou: %+v", got)
	}
}

// Mudar a repetição no dia em que a tarefa foi feita não pode sumir com ela.
func TestScheduleChangedOnTheDayItWasDone(t *testing.T) {
	env := newTasksEnv(t) // 15/12/2026
	body := `{"title":"Trocar o filtro","expected_duration":20,"effort":"light","freq":"daily","interval":2,
		"repeat_from":"completion","assignee_mode":"fixed","assignee":"user-a","category_id":"cat-1"}`
	env.do("POST", "/tasks", body, "user-a")
	if code, got := env.do("POST", "/occurrences/task-1/2026-12-15/complete", "", "user-a"); code != 200 {
		t.Fatalf("concluir = %d %v", code, got)
	}
	env.do("PUT", "/tasks/task-1", strings.Replace(body, `"interval":2`, `"interval":3`, 1), "user-a")

	code, next := env.do("GET", "/tasks/task-1/next", "", "user-a")
	if want := (map[string]any{"due_date": "2026-12-16", "assignee": "user-a", "overdue": false}); code != 200 || !maps.Equal(next, want) {
		t.Errorf("próxima = %d %v, quer %v", code, next, want)
	}
	if got := env.future("task-1"); !strings.HasPrefix(got, "12-16:user-a:planned 12-19:user-a:ghost") {
		t.Errorf("futuras = %q", got)
	}
}

type conflictRepo struct{ *tasks.MemoryRepository }

func (conflictRepo) Update(context.Context, tasks.Task, int) error { return tasks.ErrConflict }

func TestUpdateTaskConflict(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	a := auth.New(auth.Config{Passwords: map[string]string{"user-a": "x", "user-b": "y"}, Secret: []byte("segredo")})
	h := NewRouter(Deps{Auth: a, Users: users.NewMemoryRepository(userA, userB), Tasks: conflictRepo{env.repo}, Categories: env.cats})
	tok, _ := a.Issue("user-a")
	w := do(h, "PUT", "/tasks/task-1", weeklyBody, map[string]string{"Authorization": "Bearer " + tok})
	if w.Code != 409 {
		t.Fatalf("status = %d", w.Code)
	}
}

// future resume as ocorrências futuras gravadas como "MM-DD:dono:status".
func (e *tasksEnv) future(id string) string {
	list, _ := e.store.ListOccurrences(context.Background(), id, "")
	var out []string
	for _, o := range list {
		if o.Status == occurrences.StatusPlanned || o.Status == occurrences.StatusGhost {
			out = append(out, o.DueDate[5:]+":"+o.Assignee+":"+o.Status)
		}
	}
	return strings.Join(out, " ")
}

func TestTaskWritesRefreshTheFuture(t *testing.T) {
	env := newTasksEnv(t)                          // 15/12 (terça) em SP
	env.do("POST", "/tasks", weeklyBody, "user-a") // seg e qui, alternada, vez de B
	if got := env.future("task-1"); !strings.HasPrefix(got, "12-17:user-b:planned 12-21:user-a:planned 12-24:user-b:planned") ||
		!strings.HasSuffix(got, "03-29:user-a:planned") {
		t.Fatalf("POST: %s", got)
	}

	// passar a de 21 e mudar a regra (só sexta): o passe era da regra antiga
	if code, _ := env.do("POST", "/occurrences/task-1/2026-12-21/delegate", "", "user-a"); code != 200 {
		t.Fatalf("passar: %d", code)
	}
	env.do("PUT", "/tasks/task-1", strings.Replace(weeklyBody, `"weekdays":[4,1]`, `"weekdays":[5]`, 1), "user-a")
	if o, has, _ := env.store.GetOccurrence(context.Background(), "task-1", "2026-12-21"); has {
		t.Fatalf("passe da regra antiga ficou: %+v", o)
	}
	if got := env.future("task-1"); !strings.HasPrefix(got, "12-18:user-b:planned 12-25:user-a:planned") || strings.Contains(got, "12-17") {
		t.Fatalf("PUT com regra nova: %s", got)
	}

	// trocar a vez à mão: as datas futuras trocam de dono
	env.do("PUT", "/tasks/task-1", strings.Replace(strings.Replace(weeklyBody, `"weekdays":[4,1]`, `"weekdays":[5]`, 1), `"assignee":"user-b"`, `"assignee":"user-a"`, 1), "user-a")
	if got := env.future("task-1"); !strings.HasPrefix(got, "12-18:user-a:planned 12-25:user-b:planned") {
		t.Fatalf("PUT com a vez trocada: %s", got)
	}

	if code, _ := env.do("DELETE", "/tasks/task-1", "", "user-a"); code != 204 {
		t.Fatalf("excluir: %d", code)
	}
	if got := env.future("task-1"); got != "" {
		t.Fatalf("DELETE: %s", got)
	}
}

func TestUpdateTaskTurnByHand(t *testing.T) {
	env := newTasksEnv(t)
	env.do("POST", "/tasks", weeklyBody, "user-a")
	env.do("PUT", "/tasks/task-1", strings.Replace(weeklyBody, "Lavar a louça", "Louça", 1), "user-a")
	if got := env.repo.Raw("task-1").TurnSynced; got != "" {
		t.Fatalf("sem trocar a vez: turn_synced = %q", got)
	}
	// a vez escolhida à mão vale como está hoje: antecipadas que já
	// chegaram não contam mais
	env.do("PUT", "/tasks/task-1", strings.Replace(weeklyBody, `"assignee":"user-b"`, `"assignee":"user-a"`, 1), "user-a")
	if got := env.repo.Raw("task-1").TurnSynced; got != "2026-12-15" {
		t.Fatalf("vez trocada: turn_synced = %q", got)
	}
}

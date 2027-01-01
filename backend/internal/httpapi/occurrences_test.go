package httpapi

import (
	"fmt"
	"reflect"
	"strings"
	"testing"
	"time"
)

// dailyBody: diária, alternada, vez de user-a, 20 min.
const dailyBody = `{"title":"Louça","expected_duration":20,"effort":"light","freq":"daily",
	"interval":1,"repeat_from":"due","assignee_mode":"alternating","assignee":"user-a","category_id":"cat-1"}`

// todayEnv cria a diária em 15/12 (SP) e avança o relógio para 16/12.
func todayEnv(t *testing.T) *tasksEnv {
	env := newTasksEnv(t)
	if code, _ := env.do("POST", "/tasks", dailyBody, "user-a"); code != 201 {
		t.Fatalf("criar tarefa: %d", code)
	}
	*env.clock = fixedNow.Add(24 * time.Hour) // 16/12 22h30 em SP
	return env
}

func occs(body map[string]any) []map[string]any {
	var out []map[string]any
	for _, o := range body["occurrences"].([]any) {
		out = append(out, o.(map[string]any))
	}
	return out
}

func TestTodayRequiresAuth(t *testing.T) {
	env := todayEnv(t)
	if code, _ := env.do("GET", "/today", "", "ninguém"); code != 401 {
		t.Fatalf("status = %d", code)
	}
}

func TestTodayLists(t *testing.T) {
	env := todayEnv(t)
	code, body := env.do("GET", "/today", "", "user-b")
	if code != 200 || body["date"] != "2026-12-16" {
		t.Fatalf("status %d body %v", code, body)
	}
	list := occs(body)
	if len(list) != 2 {
		t.Fatalf("esperava 15 (atrasada) e 16: %v", list)
	}
	first := list[0]
	if first["task_id"] != "task-1" || first["due_date"] != "2026-12-15" || first["overdue"] != true ||
		first["status"] != "pending" || first["assignee"] != "user-a" || first["title"] != "Louça" ||
		first["expected_duration"] != float64(20) || first["assignee_mode"] != "alternating" {
		t.Fatalf("atrasada = %v", first)
	}
}

func TestTodayEmptyIsArray(t *testing.T) {
	env := newTasksEnv(t)
	_, body := env.do("GET", "/today", "", "user-a")
	if list, ok := body["occurrences"].([]any); !ok || len(list) != 0 {
		t.Fatalf("occurrences = %#v", body["occurrences"])
	}
}

func TestCompleteUndoAdjust(t *testing.T) {
	env := todayEnv(t)
	code, body := env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")
	occ, _ := body["occurrence"].(map[string]any)
	if code != 200 || occ["done_by"] != "user-b" || occ["duration"] != float64(20) || occ["assignee"] != "user-a" {
		t.Fatalf("complete: %d %v", code, body)
	}
	if _, has := occ["prev"]; has {
		t.Fatal("prev é interno")
	}
	code, body = env.do("PATCH", "/occurrences/task-1/2026-12-16", `{"duration":45}`, "user-b")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["duration"] != float64(45) {
		t.Fatalf("patch: %d %v", code, body)
	}
	_, today := env.do("GET", "/today", "", "user-a")
	last := occs(today)[1]
	if last["status"] != "done" || last["done_by"] != "user-b" || last["duration"] != float64(45) {
		t.Fatalf("feita = %v", last)
	}
	if code, _ := env.do("POST", "/occurrences/task-1/2026-12-16/undo", "", "user-a"); code != 200 {
		t.Fatalf("undo: %d", code)
	}
	if code, body := env.do("POST", "/occurrences/task-1/2026-12-16/undo", "", "user-a"); code != 404 {
		t.Fatalf("undo de novo: %d %v", code, body)
	}
}

func TestCompleteWithDuration(t *testing.T) {
	env := todayEnv(t)
	code, body := env.do("POST", "/occurrences/task-1/2026-12-15/complete", `{"duration":35}`, "user-a")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["duration"] != float64(35) {
		t.Fatalf("%d %v", code, body)
	}
}

func TestSkipAndDelegate(t *testing.T) {
	env := todayEnv(t)
	if code, _ := env.do("POST", "/occurrences/task-1/2026-12-15/skip", "", "user-a"); code != 200 {
		t.Fatalf("skip: %d", code)
	}
	code, body := env.do("POST", "/occurrences/task-1/2026-12-16/delegate", "", "user-a")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["assignee"] != "user-b" {
		t.Fatalf("delegate: %d %v", code, body)
	}
	_, today := env.do("GET", "/today", "", "user-a")
	if list := occs(today); len(list) != 1 || list[0]["assignee"] != "user-b" {
		t.Fatalf("today = %v", list)
	}
}

func TestOccurrenceErrors(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", "", "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-a")
	cases := []struct {
		method, path, body string
		want               int
	}{
		{"POST", "/occurrences/nada/2026-12-16/complete", "", 404},
		{"POST", "/occurrences/task-1/2026-12-16/complete", "", 409}, // já feita
		{"POST", "/occurrences/task-1/2027-04-01/skip", "", 409},     // depois da janela
		{"POST", "/occurrences/task-1/2026-12-10/undo", "", 404},     // sem registro
		{"POST", "/occurrences/task-1/2026-12-16/complete", `{"duration":0}`, 400},
		{"POST", "/occurrences/task-1/2026-12-16/complete", `{"duration":"x"}`, 400},
		{"PATCH", "/occurrences/task-1/2026-12-16", `{"duration":241}`, 400},
		{"PATCH", "/occurrences/task-1/2026-12-16", `{}`, 400},
		{"PATCH", "/occurrences/task-1/2026-12-14", `{"duration":10}`, 404},
		{"POST", "/occurrences/task-1/2026-12-16/explode", "", 404},
	}
	for _, c := range cases {
		code, body := env.do(c.method, c.path, c.body, "user-a")
		if code != c.want {
			t.Errorf("%s %s %s: %d %v, quer %d", c.method, c.path, c.body, code, body, c.want)
		}
		if code != 404 || c.path != "/occurrences/task-1/2026-12-16/explode" {
			if _, has := body["error"]; !has {
				t.Errorf("%s %s sem mensagem de erro", c.method, c.path)
			}
		}
	}
}

func TestUndoOlderOccurrence(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", "", "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")
	code, body := env.do("POST", "/occurrences/task-1/2026-12-15/undo", "", "user-b")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["status"] != "pending" {
		t.Fatalf("%d %v", code, body)
	}
}

func TestHistoryRoute(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", `{"duration":35}`, "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")

	if code, _ := env.do("GET", "/history", "", "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	code, body := env.do("GET", "/history", "", "user-a")
	items, _ := body["items"].([]any)
	if code != 200 || len(items) != 2 || body["next_cursor"] != "" {
		t.Fatalf("%d %v", code, body)
	}
	first := items[0].(map[string]any)
	if first["due_date"] != "2026-12-16" || first["done_by"] != "user-b" || first["title"] != "Louça" ||
		first["duration"] != float64(20) || first["task_active"] != true || first["resolved_date"] != "2026-12-16" {
		t.Fatalf("item = %v", first)
	}
	_, body = env.do("GET", "/history?by=user-a", "", "user-a")
	if items, _ := body["items"].([]any); len(items) != 1 || items[0].(map[string]any)["duration"] != float64(35) {
		t.Fatalf("filtro: %v", body)
	}
	for _, q := range []string{"?by=fulano", "?cursor=lixo!"} {
		if code, body := env.do("GET", "/history"+q, "", "user-a"); code != 400 || body["error"] == nil {
			t.Errorf("%s: %d %v", q, code, body)
		}
	}
}

func TestHistoryCategoryRoute(t *testing.T) {
	env := todayEnv(t) // task-1: cat-1
	env.do("POST", "/tasks", strings.Replace(dailyBody, "cat-1", "cat-2", 1), "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", "", "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")
	env.do("POST", "/occurrences/task-2/2026-12-16/complete", "", "user-a")
	for q, want := range map[string]int{
		"?category=cat-1":           2,
		"?category=cat-1,cat-2":     3,
		"?category=cat-1%2Ccat-2":   3, // como o front manda
		"?category=-":               0,
		"?category=-,cat-2":         1,
		"?category=":                3,
		"?by=user-a&category=cat-1": 1,
	} {
		code, body := env.do("GET", "/history"+q, "", "user-a")
		if items, _ := body["items"].([]any); code != 200 || len(items) != want {
			t.Errorf("%s: %d, %d feitas, quer %d", q, code, len(items), want)
		}
	}
}

func TestHistoryEmptyIsArray(t *testing.T) {
	env := newTasksEnv(t)
	_, body := env.do("GET", "/history", "", "user-a")
	if items, ok := body["items"].([]any); !ok || len(items) != 0 {
		t.Fatalf("items = %#v", body["items"])
	}
}

func TestHoursRoute(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", `{"duration":35}`, "user-a")
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")

	if code, _ := env.do("GET", "/hours?from=2026-12-14&to=2026-12-20", "", "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	code, body := env.do("GET", "/hours?from=2026-12-14&to=2026-12-20", "", "user-a")
	totals, _ := body["totals"].([]any)
	if code != 200 || body["from"] != "2026-12-14" || body["to"] != "2026-12-20" || len(totals) != 2 {
		t.Fatalf("%d %v", code, body)
	}
	a, b := totals[0].(map[string]any), totals[1].(map[string]any)
	if a["user"] != "user-a" || a["minutes"] != float64(35) || a["count"] != float64(1) ||
		b["user"] != "user-b" || b["minutes"] != float64(20) || b["count"] != float64(1) {
		t.Fatalf("totais = %v", totals)
	}
	for _, q := range []string{"", "?from=2026-12-14", "?from=2026-12-20&to=2026-12-14", "?from=14/12/2026&to=2026-12-20", "?from=2026-12-01&to=2027-01-01"} {
		if code, body := env.do("GET", "/hours"+q, "", "user-a"); code != 400 || body["error"] == nil {
			t.Errorf("%q: %d %v", q, code, body)
		}
	}
	if code, _ := env.do("GET", "/hours?from=2026-12-01&to=2026-12-31", "", "user-a"); code != 200 {
		t.Errorf("mês de 31 dias: %d", code)
	}
}

func TestDayRoute(t *testing.T) {
	env := newTasksEnv(t)                         // 15/12 em SP
	env.do("POST", "/tasks", dailyBody, "user-a") // 15 A; 16 B, 17 A
	if code, _ := env.do("GET", "/day/2026-12-17", "", "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	code, body := env.do("GET", "/day/2026-12-17", "", "user-b")
	if code != 200 || body["date"] != "2026-12-17" || len(occs(body)) != 1 {
		t.Fatalf("%d %v", code, body)
	}
	it := occs(body)[0]
	if it["task_id"] != "task-1" || it["due_date"] != "2026-12-17" || it["assignee"] != "user-a" || it["status"] != "pending" ||
		it["ghost"] != nil || fmt.Sprint(it["actions"]) != "[complete delegate skip]" {
		t.Fatalf("item = %v", it)
	}
	for _, date := range []string{"2026-12-15", "2026-12-14", "2027-04-01", "17-12-2026"} {
		if code, body := env.do("GET", "/day/"+date, "", "user-a"); code != 400 || body["error"] == nil {
			t.Errorf("%s: %d %v", date, code, body)
		}
	}
	if code, body := env.do("GET", "/day/2027-03-31", "", "user-a"); code != 200 || len(occs(body)) != 1 {
		t.Errorf("fim da janela: %d %v", code, body)
	}
	env.do("POST", "/occurrences/task-1/2026-12-17/skip", "", "user-a")
	if _, body := env.do("GET", "/day/2026-12-17", "", "user-a"); body["occurrences"] == nil || len(occs(body)) != 0 {
		t.Errorf("pulada some: %v", body)
	}
}

func TestHoursForecastRoute(t *testing.T) {
	env := newTasksEnv(t)                         // terça 15/12 em SP
	env.do("POST", "/tasks", dailyBody, "user-a") // 15 A; 16 B, 17 A, 18 B, 19 A, 20 B
	_, body := env.do("GET", "/hours?from=2026-12-14&to=2026-12-20&forecast=1", "", "user-a")
	totals := body["totals"].([]any)
	a, b := totals[0].(map[string]any), totals[1].(map[string]any)
	if a["forecast_minutes"] != float64(60) || a["forecast_count"] != float64(3) || b["forecast_minutes"] != float64(60) || b["forecast_count"] != float64(3) {
		t.Fatalf("totais = %v", totals)
	}
	_, body = env.do("GET", "/hours?from=2026-12-14&to=2026-12-20", "", "user-a")
	if _, has := body["totals"].([]any)[0].(map[string]any)["forecast_minutes"]; has {
		t.Fatal("sem forecast=1, sem previsto")
	}
}

func TestHoursEntriesRoute(t *testing.T) {
	env := newTasksEnv(t) // terça 15/12 em SP
	const week = "/hours?from=2026-12-14&to=2026-12-20"
	if _, body := env.do("GET", week+"&forecast=1", "", "user-a"); fmt.Sprint(body["entries"]) != "[]" {
		t.Fatalf("sem nada, entries = %#v", body["entries"])
	}
	env.do("POST", "/tasks", dailyBody, "user-a") // 15 A; 16 B, 17 A, 18 B, 19 A, 20 B
	env.do("POST", "/occurrences/task-1/2026-12-15/complete", `{"duration":35}`, "user-b")
	env.do("POST", "/unplanned", `{"title":"Tapete","date":"2026-12-19","duration":40,"effort":"light","assignee":"user-a","category_id":"cat-1"}`, "user-a")

	_, body := env.do("GET", week, "", "user-a")
	want := []any{map[string]any{"user": "user-b", "task_id": "task-1", "title": "Louça", "category_id": "cat-1", "minutes": 35.0, "count": 1.0}}
	if got := body["entries"]; !reflect.DeepEqual(got, want) {
		t.Fatalf("feito = %v", got)
	}
	_, body = env.do("GET", week+"&forecast=1", "", "user-a")
	var unplanned map[string]any
	entries := body["entries"].([]any)
	for _, e := range entries {
		if e := e.(map[string]any); e["unplanned"] == true {
			unplanned = e
		}
	}
	id, _ := unplanned["task_id"].(string)
	delete(unplanned, "task_id")
	if len(entries) != 3 || !strings.HasPrefix(id, "unplanned:") || !reflect.DeepEqual(unplanned, map[string]any{
		"user": "user-a", "title": "Tapete", "category_id": "cat-1", "unplanned": true,
		"minutes": 0.0, "count": 0.0, "forecast_minutes": 40.0, "forecast_count": 1.0}) {
		t.Fatalf("previsto = %v (%s, %v)", entries, id, unplanned)
	}
}

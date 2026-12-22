package httpapi

import (
	"net/url"
	"testing"
)

const unplannedBody = `{"title":"Lavar o tapete","date":"2026-12-16","duration":40,"effort":"heavy","done_by":"user-b","category_id":"cat-2"}`

func TestCreateUnplannedRoute(t *testing.T) {
	env := todayEnv(t) // a tarefa é task-1; a imprevista ganha task-2
	if code, _ := env.do("POST", "/unplanned", unplannedBody, "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	code, body := env.do("POST", "/unplanned", unplannedBody, "user-a")
	occ, _ := body["occurrence"].(map[string]any)
	if code != 201 || occ["task_id"] != "unplanned:task-2" || occ["unplanned"] != true || occ["done_by"] != "user-b" ||
		occ["resolved_by"] != "user-a" || occ["duration"] != float64(40) || occ["due_date"] != "2026-12-16" {
		t.Fatalf("%d %v", code, body)
	}

	_, today := env.do("GET", "/today", "", "user-a")
	var found map[string]any
	for _, o := range occs(today) {
		if o["task_id"] == "unplanned:task-2" {
			found = o
		}
	}
	if found == nil || found["category_id"] != "cat-2" || found["unplanned"] != true || found["assignee"] != "user-b" || found["status"] != "done" {
		t.Fatalf("today = %v", today)
	}

	// as ações da feita valem para ela, com o ":" codificado no caminho
	path := "/occurrences/" + url.PathEscape("unplanned:task-2") + "/2026-12-16"
	if code, body := env.do("PATCH", path, `{"duration":50}`, "user-a"); code != 200 {
		t.Fatalf("ajustar: %d %v", code, body)
	}
	if code, body := env.do("POST", path+"/complete", "", "user-a"); code != 404 {
		t.Fatalf("concluir imprevista: %d %v", code, body)
	}
	if code, body := env.do("POST", path+"/undo", "", "user-a"); code != 200 {
		t.Fatalf("desfazer: %d %v", code, body)
	}
	if code, _ := env.do("POST", path+"/undo", "", "user-a"); code != 404 {
		t.Fatalf("desfazer de novo: %d", code)
	}
}

func TestCreateUnplannedValidation(t *testing.T) {
	env := todayEnv(t)
	code, body := env.do("POST", "/unplanned", `{"title":"","date":"2026-12-17","duration":300,"effort":"x","done_by":"z"}`, "user-a")
	fields, _ := body["fields"].(map[string]any)
	if code != 400 || len(fields) != 6 || fields["category_id"] == nil || fields["date"] == nil {
		t.Fatalf("%d %v", code, body)
	}
	if code, _ := env.do("POST", "/unplanned", `{"title":`, "user-a"); code != 400 {
		t.Fatalf("corpo inválido: %d", code)
	}
}

func TestHistoryUnplannedFilter(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-b")
	env.do("POST", "/unplanned", unplannedBody, "user-a")

	code, body := env.do("GET", "/history?unplanned=1", "", "user-a")
	items, _ := body["items"].([]any)
	if code != 200 || len(items) != 1 || items[0].(map[string]any)["unplanned"] != true || items[0].(map[string]any)["task_active"] != true {
		t.Fatalf("%d %v", code, body)
	}
	if code, _ := env.do("GET", "/history?unplanned=1&by=user-a", "", "user-a"); code != 400 {
		t.Fatalf("filtro duplo: %d", code)
	}
}

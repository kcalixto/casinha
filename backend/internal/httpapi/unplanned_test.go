package httpapi

import (
	"fmt"
	"testing"
)

const unplannedBody = `{"title":"Lavar o tapete","date":"2026-12-16","duration":40,"effort":"heavy","assignee":"user-b","category_id":"cat-2"}`

// unplannedPath é o caminho da imprevista do unplannedBody, com o ":"
// codificado como o front manda.
const unplannedPath = "/occurrences/unplanned%3Atask-2/2026-12-16"

// findUnplanned acha a imprevista na lista do /today ou do /day.
func findUnplanned(body map[string]any) map[string]any {
	for _, o := range occs(body) {
		if o["task_id"] == "unplanned:task-2" {
			return o
		}
	}
	return nil
}

func TestCreateUnplannedRoute(t *testing.T) {
	env := todayEnv(t) // a tarefa é task-1; a imprevista ganha task-2
	if code, _ := env.do("POST", "/unplanned", unplannedBody, "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	code, body := env.do("POST", "/unplanned", unplannedBody, "user-a")
	occ, _ := body["occurrence"].(map[string]any)
	if code != 201 || occ["task_id"] != "unplanned:task-2" || occ["unplanned"] != true || occ["assignee"] != "user-b" ||
		occ["status"] != "pending" || occ["expected_duration"] != float64(40) || occ["due_date"] != "2026-12-16" {
		t.Fatalf("%d %v", code, body)
	}
	for _, k := range []string{"done_by", "duration", "resolved_at", "resolved_by"} {
		if _, has := occ[k]; has {
			t.Errorf("pendente com %s: %v", k, occ)
		}
	}

	_, today := env.do("GET", "/today", "", "user-a")
	found := findUnplanned(today)
	if found == nil || found["category_id"] != "cat-2" || found["unplanned"] != true || found["assignee"] != "user-b" || found["status"] != "pending" ||
		fmt.Sprint(found["actions"]) != "[complete delegate delete]" {
		t.Fatalf("today = %v", today)
	}
}

func TestUnplannedActionsRoutes(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/unplanned", unplannedBody, "user-a")

	code, body := env.do("POST", unplannedPath+"/delegate", "", "user-a")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["assignee"] != "user-a" || occ["status"] != "pending" {
		t.Fatalf("passar: %d %v", code, body)
	}
	if code, body := env.do("POST", unplannedPath+"/undo", "", "user-a"); code != 409 {
		t.Fatalf("desfazer a pendente: %d %v", code, body)
	}
	if code, body := env.do("PATCH", unplannedPath, `{"duration":50}`, "user-a"); code != 409 {
		t.Fatalf("ajustar a pendente: %d %v", code, body)
	}
	if code, body := env.do("POST", unplannedPath+"/skip", "", "user-a"); code != 404 {
		t.Fatalf("pular: %d %v", code, body)
	}

	code, body = env.do("POST", unplannedPath+"/complete", "", "user-b")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["done_by"] != "user-b" || occ["assignee"] != "user-a" || occ["duration"] != float64(40) {
		t.Fatalf("concluir: %d %v", code, body)
	}
	if code, body := env.do("POST", unplannedPath+"/complete", "", "user-a"); code != 409 {
		t.Fatalf("concluir de novo: %d %v", code, body)
	}
	if code, body := env.do("PATCH", unplannedPath, `{"duration":50}`, "user-a"); code != 200 {
		t.Fatalf("ajustar: %d %v", code, body)
	}
	code, body = env.do("POST", unplannedPath+"/undo", "", "user-a")
	if occ, _ := body["occurrence"].(map[string]any); code != 200 || occ["status"] != "pending" || occ["assignee"] != "user-a" || occ["expected_duration"] != float64(40) {
		t.Fatalf("desfazer: %d %v", code, body)
	}
}

func TestDeleteUnplannedRoute(t *testing.T) {
	env := todayEnv(t)
	env.do("POST", "/unplanned", unplannedBody, "user-a")
	if code, _ := env.do("DELETE", unplannedPath+"?status=pending", "", "ninguém"); code != 401 {
		t.Fatalf("sem login: %d", code)
	}
	// a outra pessoa concluiu depois que a tela carregou
	env.do("POST", unplannedPath+"/complete", "", "user-b")
	if code, body := env.do("DELETE", unplannedPath+"?status=pending", "", "user-a"); code != 409 {
		t.Fatalf("excluir a que mudou: %d %v", code, body)
	}
	if code, body := env.do("DELETE", unplannedPath+"?status=done", "", "user-b"); code != 204 {
		t.Fatalf("excluir: %d %v", code, body)
	}
	_, today := env.do("GET", "/today", "", "user-a")
	if findUnplanned(today) != nil {
		t.Fatalf("continua na Hoje: %v", today)
	}
	if code, _ := env.do("DELETE", unplannedPath+"?status=done", "", "user-b"); code != 404 {
		t.Fatalf("excluir de novo: %d", code)
	}

	// ocorrência de tarefa não se apaga por aqui
	env.do("POST", "/occurrences/task-1/2026-12-16/complete", "", "user-a")
	if code, _ := env.do("DELETE", "/occurrences/task-1/2026-12-16?status=done", "", "user-a"); code != 404 {
		t.Fatalf("ocorrência de tarefa: %d", code)
	}
	if _, has, _ := env.store.GetOccurrence(t.Context(), "task-1", "2026-12-16"); !has {
		t.Fatal("apagou a ocorrência da tarefa")
	}
}

func TestCreateUnplannedValidation(t *testing.T) {
	env := todayEnv(t)
	code, body := env.do("POST", "/unplanned", `{"title":"","date":"2026-12-15","duration":300,"effort":"x","assignee":"z"}`, "user-a")
	fields, _ := body["fields"].(map[string]any)
	if code != 400 || len(fields) != 6 || fields["category_id"] == nil || fields["date"] != "A data não pode ser no passado." || fields["assignee"] != "Escolha quem faz." {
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
	if _, body := env.do("GET", "/history?unplanned=1", "", "user-a"); len(body["items"].([]any)) != 0 {
		t.Fatalf("pendente no histórico: %v", body)
	}
	env.do("POST", unplannedPath+"/complete", "", "user-a")

	code, body := env.do("GET", "/history?unplanned=1", "", "user-a")
	items, _ := body["items"].([]any)
	if code != 200 || len(items) != 1 || items[0].(map[string]any)["unplanned"] != true || items[0].(map[string]any)["task_active"] != true {
		t.Fatalf("%d %v", code, body)
	}
	if code, _ := env.do("GET", "/history?unplanned=1&by=user-a", "", "user-a"); code != 400 {
		t.Fatalf("filtro duplo: %d", code)
	}
}

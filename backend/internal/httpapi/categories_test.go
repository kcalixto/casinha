package httpapi

import (
	"strings"
	"testing"
)

const catBody = `{"name":" Lavanderia ","color":"#2FA6B8","icon":"washing-machine"}`

func TestCategoriesRequireAuth(t *testing.T) {
	env := newTasksEnv(t)
	if code, _ := env.do("GET", "/categories", "", "ninguém"); code != 401 {
		t.Fatalf("status = %d", code)
	}
}

func TestListCategories(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("GET", "/categories", "", "user-a")
	list, _ := body["categories"].([]any)
	if code != 200 || len(list) != 2 || list[0].(map[string]any)["name"] != "Cozinha" || list[0].(map[string]any)["icon"] != "chef-hat" {
		t.Fatalf("%d %v", code, body)
	}
}

func TestCreateCategory(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("POST", "/categories", catBody, "user-b")
	c, _ := body["category"].(map[string]any)
	if code != 201 || c["id"] != "task-1" || c["name"] != "Lavanderia" || c["color"] != "#2FA6B8" || c["icon"] != "washing-machine" ||
		c["created_at"] != "2026-12-15T22:30:00-03:00" {
		t.Fatalf("%d %v", code, body)
	}
	if _, err := env.cats.Get(t.Context(), "task-1"); err != nil {
		t.Fatal(err)
	}
}

func TestCreateCategoryRejectsOptionsOutsideTheList(t *testing.T) {
	env := newTasksEnv(t)
	cases := map[string]string{
		"invalid_icon":    strings.Replace(catBody, "washing-machine", "rocket", 1),
		"invalid_color":   strings.Replace(catBody, "#2FA6B8", "#000000", 1),
		"dados inválidos": strings.Replace(catBody, "Lavanderia", "cozinha", 1),
	}
	for code, body := range cases {
		status, resp := env.do("POST", "/categories", body, "user-a")
		fields, _ := resp["fields"].(map[string]any)
		if status != 400 || resp["error"] != code || len(fields) != 1 {
			t.Errorf("%s: %d %v", code, status, resp)
		}
	}
	if status, _ := env.do("POST", "/categories", `{"name":`, "user-a"); status != 400 {
		t.Errorf("corpo inválido: %d", status)
	}
	if list, _ := env.cats.List(t.Context()); len(list) != 2 {
		t.Fatalf("gravou com erro: %+v", list)
	}
}

func TestUpdateCategory(t *testing.T) {
	env := newTasksEnv(t)
	*env.clock = fixedNow.Add(24 * 3600e9)
	code, body := env.do("PUT", "/categories/cat-1", `{"name":"Cozinha e copa","color":"#E07B2E","icon":"utensils"}`, "user-a")
	c, _ := body["category"].(map[string]any)
	if code != 200 || c["name"] != "Cozinha e copa" || c["icon"] != "utensils" || c["updated_at"] != "2026-12-16T22:30:00-03:00" {
		t.Fatalf("%d %v", code, body)
	}
	// o mesmo nome dela não conta como repetido
	if code, body := env.do("PUT", "/categories/cat-1", `{"name":"cozinha e copa","color":"#E07B2E","icon":"utensils"}`, "user-a"); code != 200 {
		t.Fatalf("mesmo nome: %d %v", code, body)
	}
	if code, body := env.do("PUT", "/categories/cat-1", `{"name":"X","color":"#E07B2E","icon":"rocket"}`, "user-a"); code != 400 || body["error"] != "invalid_icon" {
		t.Fatalf("ícone fora: %d %v", code, body)
	}
	if code, body := env.do("PUT", "/categories/cat-1", `{"name":"X","color":"#123456","icon":"utensils"}`, "user-a"); code != 400 || body["error"] != "invalid_color" {
		t.Fatalf("cor fora: %d %v", code, body)
	}
	if code, _ := env.do("PUT", "/categories/nada", catBody, "user-a"); code != 404 {
		t.Fatalf("inexistente: %d", code)
	}
}

func TestTaskRequiresExistingCategory(t *testing.T) {
	env := newTasksEnv(t)
	code, body := env.do("POST", "/tasks", strings.Replace(weeklyBody, "cat-1", "cat-9", 1), "user-a")
	fields, _ := body["fields"].(map[string]any)
	if code != 400 || fields["category_id"] != "Escolha a categoria." {
		t.Fatalf("%d %v", code, body)
	}
}

func TestCategoryInUseMoveAndDelete(t *testing.T) {
	env := todayEnv(t)                                                                            // task-1 na cat-1
	env.do("POST", "/tasks", strings.Replace(weeklyBody, "Lavar a louça", "Varrer", 1), "user-a") // task-2 na cat-1
	env.do("DELETE", "/tasks/task-2", "", "user-a")                                               // excluída também conta
	env.do("POST", "/unplanned", strings.Replace(unplannedBody, "cat-2", "cat-1", 1), "user-a")   // unplanned:task-3

	code, body := env.do("GET", "/categories/cat-1", "", "user-a")
	c, _ := body["category"].(map[string]any)
	if code != 200 || c["name"] != "Cozinha" || body["in_use"] != float64(3) {
		t.Fatalf("%d %v", code, body)
	}
	if code, _ := env.do("GET", "/categories/nada", "", "user-a"); code != 404 {
		t.Fatalf("get inexistente: %d", code)
	}

	if code, body := env.do("DELETE", "/categories/cat-1", "", "user-a"); code != 409 || body["error"] != "Mova as tarefas antes de excluir." {
		t.Fatalf("excluir em uso: %d %v", code, body)
	}

	for _, bad := range []string{`{"to":"cat-1"}`, `{"to":"cat-9"}`, `{"to":""}`, `lixo`} {
		if code, _ := env.do("POST", "/categories/cat-1/move", bad, "user-a"); code != 400 {
			t.Fatalf("mover %s: %d", bad, code)
		}
	}
	if code, _ := env.do("POST", "/categories/nada/move", `{"to":"cat-2"}`, "user-a"); code != 404 {
		t.Fatalf("mover inexistente: %d", code)
	}

	code, body = env.do("POST", "/categories/cat-1/move", `{"to":"cat-2"}`, "user-a")
	if code != 200 || body["moved"] != float64(3) {
		t.Fatalf("mover: %d %v", code, body)
	}
	if t1, t2 := env.repo.Raw("task-1"), env.repo.Raw("task-2"); t1.CategoryID != "cat-2" || t2.CategoryID != "cat-2" || t1.Version != 2 {
		t.Fatalf("tarefas = %+v / %+v", t1, t2)
	}
	if o, _, _ := env.store.GetOccurrence(t.Context(), "unplanned:task-3", "2026-12-16"); o.CategoryID != "cat-2" {
		t.Fatalf("imprevista = %+v", o)
	}
	// repetir não faz nada
	if code, body := env.do("POST", "/categories/cat-1/move", `{"to":"cat-2"}`, "user-a"); code != 200 || body["moved"] != float64(0) {
		t.Fatalf("mover de novo: %d %v", code, body)
	}

	if _, body := env.do("GET", "/categories/cat-1", "", "user-a"); body["in_use"] != float64(0) {
		t.Fatalf("in_use depois = %v", body)
	}
	if code, _ := env.do("DELETE", "/categories/cat-1", "", "user-a"); code != 204 {
		t.Fatalf("excluir: %d", code)
	}
	if code, _ := env.do("DELETE", "/categories/cat-1", "", "user-a"); code != 404 {
		t.Fatalf("excluir de novo: %d", code)
	}
}

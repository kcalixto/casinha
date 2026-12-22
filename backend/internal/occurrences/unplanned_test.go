package occurrences

import (
	"errors"
	"testing"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func unplannedIn(patch func(*UnplannedInput)) UnplannedInput {
	in := UnplannedInput{Title: "  Lavar o tapete ", Date: "2026-12-16", Duration: 40, Effort: tasks.EffortHeavy, DoneBy: "user-b", CategoryID: "cat-2"}
	if patch != nil {
		patch(&in)
	}
	return in
}

func TestCreateUnplanned(t *testing.T) {
	e := newEnv(t)
	occ, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(nil), "user-a")
	e.must(err)
	want := Occurrence{
		TaskID: "unplanned:u1", DueDate: "2026-12-16", Status: StatusDone, Assignee: "user-b", DoneBy: "user-b",
		Duration: 40, Effort: tasks.EffortHeavy, Title: "Lavar o tapete", ResolvedBy: "user-a",
		ResolvedDate: "2026-12-16", ResolvedAt: "2026-12-16T10:00:00-03:00", Kind: KindDone, Unplanned: true, CategoryID: "cat-2",
	}
	if occ != want {
		t.Fatalf("occ = %+v\nwant  %+v", occ, want)
	}
	if got, has, _ := e.store.GetOccurrence(ctx, "unplanned:u1", "2026-12-16"); !has || got != want {
		t.Fatalf("gravada = %+v (%v)", got, has)
	}
	if !IsUnplanned(occ.TaskID) || IsUnplanned("t1") {
		t.Fatal("IsUnplanned")
	}
}

func TestCreateUnplannedPastDateKeepsTheChosenDay(t *testing.T) {
	e := newEnv(t)
	e.now = e.now.Add(5*time.Hour + 7*time.Minute)
	occ, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(func(in *UnplannedInput) { in.Date = "2026-12-10" }), "user-a")
	e.must(err)
	if occ.DueDate != "2026-12-10" || occ.ResolvedDate != "2026-12-10" || occ.ResolvedAt != "2026-12-10T15:07:00-03:00" {
		t.Fatalf("occ = %+v", occ)
	}
}

func TestCreateUnplannedValidation(t *testing.T) {
	e := newEnv(t)
	cases := map[string]func(*UnplannedInput){
		"title":       func(in *UnplannedInput) { in.Title = "   " },
		"date":        func(in *UnplannedInput) { in.Date = "2026-12-17" },
		"duration":    func(in *UnplannedInput) { in.Duration = 241 },
		"effort":      func(in *UnplannedInput) { in.Effort = "x" },
		"done_by":     func(in *UnplannedInput) { in.DoneBy = "user-c" },
		"category_id": func(in *UnplannedInput) { in.CategoryID = "cat-9" },
	}
	for field, patch := range cases {
		_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(patch), "user-a")
		var fe tasks.FieldErrors
		if !errors.As(err, &fe) || fe[field] == "" || len(fe) != 1 {
			t.Errorf("%s: err = %v", field, err)
		}
	}
	_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(func(in *UnplannedInput) { in.Date = "16/12/2026"; in.Duration = 0 }), "user-a")
	var fe tasks.FieldErrors
	if !errors.As(err, &fe) || fe["date"] == "" || fe["duration"] == "" {
		t.Fatalf("data inválida: %v", err)
	}
	if recs, _, _ := e.store.ListHistory(ctx, HistoryFilter{}, "", 10); len(recs) != 0 {
		t.Fatalf("gravou com erro: %+v", recs)
	}
}

func TestUnplannedInTodayHistoryAndHours(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	_, err := e.svc.CreateUnplanned(ctx, "hoje", unplannedIn(nil), "user-a")
	e.must(err)
	_, err = e.svc.CreateUnplanned(ctx, "ontem", unplannedIn(func(in *UnplannedInput) { in.Date = "2026-12-15"; in.Duration = 15 }), "user-a")
	e.must(err)

	if got := e.today(); got != "unplanned:hoje:2026-12-16:user-b:done:por=user-b:40min | t1:2026-12-16:user-a:pending" {
		t.Fatalf("today = %s", got)
	}
	items, _ := e.svc.Today(ctx)
	if it := items[0]; !it.Unplanned || it.Title != "Lavar o tapete" || it.Effort != tasks.EffortHeavy || it.ExpectedDuration != 0 {
		t.Fatalf("item = %+v", it)
	}

	page, _, err := e.svc.History(ctx, HistoryFilter{}, "")
	e.must(err)
	if len(page) != 2 || page[0].TaskID != "unplanned:hoje" || !page[0].Unplanned || !page[0].TaskActive || page[1].ResolvedDate != "2026-12-15" {
		t.Fatalf("history = %+v", page)
	}

	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	page, _, err = e.svc.History(ctx, HistoryFilter{Unplanned: true}, "")
	e.must(err)
	if len(page) != 2 || !page[0].Unplanned || !page[1].Unplanned {
		t.Fatalf("filtro imprevistas = %+v", page)
	}

	totals, err := e.svc.Hours(ctx, NewDate(2026, 12, 15), NewDate(2026, 12, 15))
	e.must(err)
	if totals[1].Minutes != 15 || totals[1].Count != 1 {
		t.Fatalf("horas de ontem = %+v", totals)
	}
}

func TestUnplannedUndoAndAdjust(t *testing.T) {
	e := newEnv(t)
	_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(nil), "user-a")
	e.must(err)

	occ, err := e.svc.AdjustDuration(ctx, "unplanned:u1", "2026-12-16", 55)
	e.must(err)
	if got, _, _ := e.store.GetOccurrence(ctx, "unplanned:u1", "2026-12-16"); occ.Duration != 55 || got.Duration != 55 || !got.Unplanned {
		t.Fatalf("ajuste = %+v / %+v", occ, got)
	}
	if _, err := e.svc.AdjustDuration(ctx, "unplanned:u1", "2026-12-16", 0); !errors.Is(err, ErrInvalidDuration) {
		t.Fatalf("duração inválida: %v", err)
	}

	_, err = e.svc.Undo(ctx, "unplanned:u1", "2026-12-16")
	e.must(err)
	if _, has, _ := e.store.GetOccurrence(ctx, "unplanned:u1", "2026-12-16"); has {
		t.Fatal("desfazer não apagou")
	}
	if _, err := e.svc.Undo(ctx, "unplanned:u1", "2026-12-16"); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("segundo desfazer: %v", err)
	}
	if _, err := e.svc.AdjustDuration(ctx, "unplanned:u1", "2026-12-16", 30); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("ajustar apagada: %v", err)
	}
}

func TestUnplannedRejectsSeriesActions(t *testing.T) {
	e := newEnv(t)
	_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(nil), "user-a")
	e.must(err)
	if _, err := e.svc.Complete(ctx, "unplanned:u1", "2026-12-16", "user-a", nil); !errors.Is(err, tasks.ErrNotFound) {
		t.Errorf("complete: %v", err)
	}
	if _, err := e.svc.Skip(ctx, "unplanned:u1", "2026-12-16", "user-a"); !errors.Is(err, tasks.ErrNotFound) {
		t.Errorf("skip: %v", err)
	}
	if _, err := e.svc.Delegate(ctx, "unplanned:u1", "2026-12-16", "user-a"); !errors.Is(err, tasks.ErrNotFound) {
		t.Errorf("delegate: %v", err)
	}
}

func TestCreateUnplannedRequiresCategory(t *testing.T) {
	e := newEnv(t)
	_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(func(in *UnplannedInput) { in.CategoryID = "" }), "user-a")
	var fe tasks.FieldErrors
	if !errors.As(err, &fe) || fe["category_id"] != "Escolha a categoria." {
		t.Fatalf("err = %v", err)
	}
}

func TestCategoryInTodayAndHistory(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	e.add("t2", daily(func(i *tasks.Input) { i.Title = "Varrer"; i.CategoryID = "cat-2" }), "2026-12-16")
	_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(nil), "user-a")
	e.must(err)

	items, err := e.svc.Today(ctx)
	e.must(err)
	got := map[string]string{}
	for _, it := range items {
		got[it.TaskID] = it.CategoryID
	}
	if got["t1"] != "cat-1" || got["t2"] != "cat-2" || got["unplanned:u1"] != "cat-2" {
		t.Fatalf("categorias no today = %v", got)
	}

	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	_, err = e.svc.Complete(ctx, "t2", "2026-12-16", "user-a", nil)
	e.must(err)
	// a categoria segue a tarefa (mover muda o histórico), inclusive excluída
	t2 := e.task("t2")
	t2.CategoryID = "cat-1"
	e.must(e.tasks.Update(ctx, t2, t2.Version))
	e.must(e.tasks.SoftDelete(ctx, "t2", "2026-12-16T11:00:00-03:00"))

	page, _, err := e.svc.History(ctx, HistoryFilter{}, "")
	e.must(err)
	got = map[string]string{}
	for _, it := range page {
		got[it.TaskID] = it.CategoryID
	}
	if got["t1"] != "cat-1" || got["t2"] != "cat-1" || got["unplanned:u1"] != "cat-2" {
		t.Fatalf("categorias no histórico = %v", got)
	}
}

package occurrences

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

var sp = func() *time.Location {
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		panic(err)
	}
	return loc
}()

type env struct {
	t     *testing.T
	svc   *Service
	tasks *tasks.MemoryRepository
	store *MemoryStore
	now   time.Time
}

// newEnv começa em 16/12/2026 (quarta), 10h em São Paulo.
func newEnv(t *testing.T) *env {
	repo := tasks.NewMemoryRepository()
	e := &env{t: t, tasks: repo, store: NewMemoryStore(repo), now: time.Date(2026, 12, 16, 10, 0, 0, 0, sp)}
	e.svc = &Service{Tasks: repo, Store: e.store, Now: func() time.Time { return e.now }, Loc: sp, Aliases: []string{"user-a", "user-b"}}
	return e
}

func (e *env) setDay(day int) { e.now = time.Date(2026, 12, day, 10, 0, 0, 0, sp) }

func daily(patch func(*tasks.Input)) tasks.Input {
	in := tasks.Input{Title: "Louça", ExpectedDuration: 20, Effort: tasks.EffortLight, Freq: tasks.FreqDaily, Interval: 1,
		RepeatFrom: tasks.RepeatFromDue, AssigneeMode: tasks.AssigneeAlternating, Assignee: "user-a"}
	if patch != nil {
		patch(&in)
	}
	return in
}

func (e *env) add(id string, in tasks.Input, start string) {
	e.t.Helper()
	if err := e.tasks.Create(context.Background(), tasks.Task{ID: id, Input: in, StartDate: start, Version: 1}); err != nil {
		e.t.Fatal(err)
	}
}

func (e *env) task(id string) tasks.Task { return e.tasks.Raw(id) }

// today resume GET /today como "due:assignee:status[:overdue]".
func (e *env) today() string {
	e.t.Helper()
	items, err := e.svc.Today(context.Background())
	if err != nil {
		e.t.Fatal(err)
	}
	var out []string
	for _, it := range items {
		s := fmt.Sprintf("%s:%s:%s:%s", it.TaskID, it.DueDate, it.Assignee, it.Status)
		if it.Overdue {
			s += ":atrasada"
		}
		if it.Status == StatusDone {
			s += fmt.Sprintf(":por=%s:%dmin", it.DoneBy, it.Duration)
		}
		out = append(out, s)
	}
	return strings.Join(out, " | ")
}

func (e *env) must(err error) {
	e.t.Helper()
	if err != nil {
		e.t.Fatal(err)
	}
}

var ctx = context.Background()

func TestTodayAccumulatesAsSeparateOccurrences(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-14")
	want := "t1:2026-12-14:user-a:pending:atrasada | t1:2026-12-15:user-a:pending:atrasada | t1:2026-12-16:user-a:pending"
	if got := e.today(); got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
}

func TestCompleteNewerLeavesOlderAndFlipsTurn(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-14")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	// a vez foi para user-b; as pendentes não delegadas acompanham a vez
	want := "t1:2026-12-14:user-b:pending:atrasada | t1:2026-12-15:user-b:pending:atrasada | t1:2026-12-16:user-a:done:por=user-a:20min"
	if got := e.today(); got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
	task := e.task("t1")
	if task.Assignee != "user-b" || task.LastResolved != "2026-12-16" || task.Version != 2 {
		t.Fatalf("tarefa = %+v", task)
	}
	if task.SettledThrough != "" && task.SettledThrough != "2026-12-13" {
		t.Fatalf("settled não pode avançar com 14 e 15 pendentes: %q", task.SettledThrough)
	}
}

func TestSettledAdvancesAndSkipKeepsTurn(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-14")
	_, err := e.svc.Skip(ctx, "t1", "2026-12-14", "user-a")
	e.must(err)
	if got := e.task("t1"); got.SettledThrough != "2026-12-14" || got.Assignee != "user-a" {
		t.Fatalf("depois de pular 14: %+v", got)
	}
	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil)
	e.must(err)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-15", "user-a", nil)
	e.must(err)
	if got := e.task("t1"); got.SettledThrough != "2026-12-16" {
		t.Fatalf("settled deveria ir a 16: %+v", got)
	}
	// pulada não aparece; as duas feitas hoje sim. user-b concluiu a de 16
	// na vez de user-a, então a vez voltou para user-a, dona da de 15.
	want := "t1:2026-12-15:user-a:done:por=user-a:20min | t1:2026-12-16:user-a:done:por=user-b:20min"
	if got := e.today(); got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
}

func TestCompleteOtherPanelMakesTapperTheExecutor(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	occ, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil)
	e.must(err)
	if occ.Assignee != "user-a" || occ.DoneBy != "user-b" || occ.Effort != "light" || occ.Title != "Louça" {
		t.Fatalf("ocorrência = %+v", occ)
	}
	if e.task("t1").Assignee != "user-a" {
		t.Fatal("fixa não troca de responsável")
	}
}

func TestDelegatePerOccurrence(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-15")
	_, err := e.svc.Delegate(ctx, "t1", "2026-12-16", "user-a")
	e.must(err)
	want := "t1:2026-12-15:user-a:pending:atrasada | t1:2026-12-16:user-b:pending"
	if got := e.today(); got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
	// passar de volta remove a delegação
	_, err = e.svc.Delegate(ctx, "t1", "2026-12-16", "user-b")
	e.must(err)
	if _, has, _ := e.store.GetOccurrence(ctx, "t1", "2026-12-16"); has {
		t.Fatal("delegar de volta deveria apagar o registro")
	}
	if got := e.today(); !strings.Contains(got, "t1:2026-12-16:user-a:pending") {
		t.Fatalf("não voltou: %s", got)
	}
}

func TestAlternatingDelegationReturnsTurn(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16") // vez de user-a
	_, err := e.svc.Delegate(ctx, "t1", "2026-12-16", "user-a")
	e.must(err)
	if e.task("t1").Assignee != "user-a" {
		t.Fatal("delegar não muda a vez da tarefa")
	}
	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil)
	e.must(err)
	if got := e.task("t1").Assignee; got != "user-a" {
		t.Fatalf("na próxima, a vez volta para quem passou; vez = %s", got)
	}
	if got := e.today(); got != "t1:2026-12-16:user-b:done:por=user-b:20min" {
		t.Fatalf("feita deveria ficar no painel de user-b: %s", got)
	}
}

func TestRepeatFromCompletion(t *testing.T) {
	e := newEnv(t)
	every3 := daily(func(i *tasks.Input) { i.Interval = 3; i.RepeatFrom = tasks.RepeatFromCompletion })
	e.add("c1", every3, "2026-12-10")
	e.add("c2", every3, "2026-12-10")
	if got := e.today(); got != "c1:2026-12-10:user-a:pending:atrasada | c2:2026-12-10:user-a:pending:atrasada" {
		t.Fatalf("sem acúmulo, uma pendente por vez: %s", got)
	}
	_, err := e.svc.Complete(ctx, "c1", "2026-12-10", "user-a", nil)
	e.must(err)
	_, err = e.svc.Skip(ctx, "c2", "2026-12-10", "user-a")
	e.must(err)
	if c1, c2 := e.task("c1"), e.task("c2"); c1.NextDue != "2026-12-19" || c2.NextDue != "2026-12-19" {
		t.Fatalf("próxima conta da data da ação: c1=%s c2=%s", c1.NextDue, c2.NextDue)
	}
	e.setDay(19)
	if got := e.today(); got != "c1:2026-12-19:user-b:pending | c2:2026-12-19:user-a:pending" {
		t.Fatalf("dia 19: %s", got)
	}
}

func TestNotPending(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-14")
	e.add("w1", daily(func(i *tasks.Input) { i.Freq = tasks.FreqWeekly; i.Weekdays = []int{1} }), "2026-12-14")
	e.add("c1", daily(func(i *tasks.Input) { i.RepeatFrom = tasks.RepeatFromCompletion }), "2026-12-14")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-15", "user-a", nil)
	e.must(err)
	cases := []struct{ task, due string }{
		{"t1", "2026-12-17"}, // futuro
		{"t1", "2026-12-13"}, // antes do início
		{"t1", "2026-12-15"}, // já feita
		{"w1", "2026-12-15"}, // fora da série (terça)
		{"c1", "2026-12-16"}, // completion: só a next_due vale
		{"t1", "lixo"},
	}
	for _, c := range cases {
		if _, err := e.svc.Complete(ctx, c.task, c.due, "user-a", nil); !errors.Is(err, ErrNotPending) {
			t.Errorf("%s %s: err = %v, quer ErrNotPending", c.task, c.due, err)
		}
	}
	if _, err := e.svc.Complete(ctx, "nada", "2026-12-16", "user-a", nil); !errors.Is(err, tasks.ErrNotFound) {
		t.Errorf("tarefa inexistente: %v", err)
	}
}

func TestDurations(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-15")
	for _, bad := range []int{0, 241} {
		if _, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", &bad); !errors.Is(err, ErrInvalidDuration) {
			t.Errorf("duração %d: %v", bad, err)
		}
	}
	custom := 35
	occ, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", &custom)
	e.must(err)
	if occ.Duration != 35 {
		t.Fatalf("duração = %d", occ.Duration)
	}
	occ, err = e.svc.AdjustDuration(ctx, "t1", "2026-12-16", 240)
	e.must(err)
	if occ.Duration != 240 {
		t.Fatalf("ajuste = %d", occ.Duration)
	}
	if _, err := e.svc.AdjustDuration(ctx, "t1", "2026-12-16", 241); !errors.Is(err, ErrInvalidDuration) {
		t.Errorf("ajuste inválido: %v", err)
	}
	if _, err := e.svc.AdjustDuration(ctx, "t1", "2026-12-15", 10); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Errorf("ajuste de pendente: %v", err)
	}
}

func TestUndo(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-15")
	before := e.today()
	_, err := e.svc.Complete(ctx, "t1", "2026-12-15", "user-a", nil)
	e.must(err)
	if e.task("t1").SettledThrough != "2026-12-15" {
		t.Fatal("settled deveria avançar antes do Desfazer")
	}
	_, err = e.svc.Undo(ctx, "t1", "2026-12-15")
	e.must(err)
	if got := e.today(); got != before {
		t.Fatalf("Desfazer não restaurou:\n got %s\nwant %s", got, before)
	}
	task := e.task("t1")
	if task.Assignee != "user-a" || task.LastResolved != "" || (task.SettledThrough != "" && task.SettledThrough != "2026-12-14") {
		t.Fatalf("tarefa não restaurada: %+v", task)
	}
	if _, has, _ := e.store.GetOccurrence(ctx, "t1", "2026-12-15"); has {
		t.Fatal("ocorrência que era pendente comum deveria voltar a não ter registro")
	}
}

func TestUndoOnlyLatestAndRestoresDelegation(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-15")
	_, err := e.svc.Delegate(ctx, "t1", "2026-12-16", "user-a")
	e.must(err)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-15", "user-a", nil)
	e.must(err)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil)
	e.must(err)
	if _, err := e.svc.Undo(ctx, "t1", "2026-12-15"); !errors.Is(err, ErrCannotUndo) {
		t.Fatalf("desfazer a não-última: %v", err)
	}
	_, err = e.svc.Undo(ctx, "t1", "2026-12-16")
	e.must(err)
	occ, has, _ := e.store.GetOccurrence(ctx, "t1", "2026-12-16")
	if !has || occ.Status != StatusDelegated || occ.Assignee != "user-b" {
		t.Fatalf("deveria voltar a delegada para user-b: %+v", occ)
	}
	// agora a de 15 é a última e pode ser desfeita
	_, err = e.svc.Undo(ctx, "t1", "2026-12-15")
	e.must(err)
	if got := e.today(); got != "t1:2026-12-15:user-a:pending:atrasada | t1:2026-12-16:user-b:pending" {
		t.Fatalf("estado final: %s", got)
	}
}

func TestDoneTodayOnlyResolvedToday(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-14")
	e.setDay(15)
	_, err := e.svc.Complete(ctx, "t1", "2026-12-14", "user-a", nil)
	e.must(err)
	e.setDay(16)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-15", "user-a", nil)
	e.must(err)
	if got := e.today(); got != "t1:2026-12-15:user-a:done:por=user-a:20min | t1:2026-12-16:user-a:pending" {
		t.Fatalf("só a feita hoje aparece: %s", got)
	}
}

func TestDeletedTaskIgnored(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	e.must(e.tasks.SoftDelete(ctx, "t1", "agora"))
	if got := e.today(); got != "" {
		t.Fatalf("tarefa excluída apareceu: %s", got)
	}
	if _, err := e.svc.Undo(ctx, "t1", "2026-12-16"); !errors.Is(err, tasks.ErrNotFound) {
		t.Fatalf("ação em excluída: %v", err)
	}
}

func TestLegacyTaskWithoutState(t *testing.T) {
	e := newEnv(t)
	e.must(e.tasks.Create(ctx, tasks.Task{ID: "old", Input: daily(nil), StartDate: "2026-12-16"})) // sem version
	_, err := e.svc.Complete(ctx, "old", "2026-12-16", "user-a", nil)
	e.must(err)
	if got := e.task("old"); got.Version != 1 || got.SettledThrough != "2026-12-16" {
		t.Fatalf("tarefa antiga: %+v", got)
	}
}

func TestMemoryStoreCommitConflict(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	task := e.task("t1")
	task.Version = 5
	if err := e.store.Commit(ctx, task, 4, Occurrence{TaskID: "t1", DueDate: "2026-12-16", Status: StatusSkipped}, false); !errors.Is(err, tasks.ErrConflict) {
		t.Fatalf("err = %v, quer ErrConflict", err)
	}
	if _, has, _ := e.store.GetOccurrence(ctx, "t1", "2026-12-16"); has {
		t.Fatal("transação com conflito não pode gravar a ocorrência")
	}
}

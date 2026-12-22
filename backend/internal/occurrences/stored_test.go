package occurrences

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// stored resume as ocorrências futuras gravadas da tarefa como
// "MM-DD:dono:status".
func (e *env) stored(id string) string {
	e.t.Helper()
	list, err := e.store.ListOccurrences(ctx, id, "")
	e.must(err)
	var out []string
	for _, o := range list {
		if o.derived() {
			out = append(out, o.DueDate[5:]+":"+short(o.Assignee)+":"+o.Status)
		}
	}
	return strings.Join(out, " ")
}

func (e *env) refresh(id string) int {
	e.t.Helper()
	n, err := e.svc.RefreshFuture(ctx, id)
	e.must(err)
	return n
}

// monthly20: todo dia 20, alternada, vez de A. Em 16/12 a janela vai até 31/03.
func monthly20(patch func(*tasks.Input)) tasks.Input {
	return daily(func(i *tasks.Input) {
		i.Freq, i.MonthDay = tasks.FreqMonthly, 20
		if patch != nil {
			patch(i)
		}
	})
}

// every30: a cada 30 dias, a partir da conclusão.
func every30() tasks.Input {
	return daily(func(i *tasks.Input) { i.Interval = 30; i.RepeatFrom = tasks.RepeatFromCompletion })
}

func TestRefreshFutureWritesTheWindow(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(nil), "2026-12-16")
	if n := e.refresh("m1"); n != 4 {
		t.Fatalf("escritas = %d", n)
	}
	if got := e.stored("m1"); got != "12-20:a:planned 01-20:b:planned 02-20:a:planned 03-20:b:planned" {
		t.Fatalf("gravadas: %s", got)
	}
	if n := e.refresh("m1"); n != 0 {
		t.Fatalf("refazer sem mudança não escreve: %d", n)
	}
	o, _, _ := e.store.GetOccurrence(ctx, "m1", "2026-12-20")
	if o.GeneratedAt == "" || o.Kind != "" || o.ResolvedDate != "" {
		t.Fatalf("gravada = %+v", o)
	}
}

func TestActionsRefreshTheFuture(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(nil), "2026-12-16")
	e.refresh("m1")
	_, err := e.svc.Delegate(ctx, "m1", "2026-12-20", "user-a")
	e.must(err)
	// a passada é o registro com estado; as seguintes trocam de dono
	if got := e.stored("m1"); got != "01-20:a:planned 02-20:b:planned 03-20:a:planned" {
		t.Fatalf("depois de passar: %s", got)
	}
	if o, _, _ := e.store.GetOccurrence(ctx, "m1", "2026-12-20"); o.Status != StatusDelegated || o.Assignee != "user-b" {
		t.Fatalf("passada = %+v", o)
	}
	_, err = e.svc.Delegate(ctx, "m1", "2026-12-20", "user-b") // de volta
	e.must(err)
	if got := e.stored("m1"); got != "12-20:a:planned 01-20:b:planned 02-20:a:planned 03-20:b:planned" {
		t.Fatalf("depois de passar de volta: %s", got)
	}
}

func TestRefreshFutureCompletion(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every30(), "2026-12-16") // concreta hoje, de A
	e.refresh("c1")
	if got := e.stored("c1"); got != "01-15:b:ghost 02-14:a:ghost 03-16:b:ghost" {
		t.Fatalf("fantasmas: %s", got)
	}
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil)
	e.must(err)
	if got := e.stored("c1"); got != "01-15:b:planned 02-14:a:ghost 03-16:b:ghost" {
		t.Fatalf("a próxima vira concreta: %s", got)
	}
	_, err = e.svc.Undo(ctx, "c1", "2026-12-16")
	e.must(err)
	if got := e.stored("c1"); got != "01-15:b:ghost 02-14:a:ghost 03-16:b:ghost" {
		t.Fatalf("desfeita, volta a ser fantasma: %s", got)
	}
	e.setDay(20) // a de 16 atrasou: as fantasmas andam
	e.refresh("c1")
	if got := e.stored("c1"); got != "01-19:b:ghost 02-18:a:ghost 03-20:b:ghost" {
		t.Fatalf("atrasada: %s", got)
	}
}

func TestRefreshFuturePrunesPastAndExtendsWindow(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	e.refresh("m1")
	e.now = time.Date(2027, 1, 2, 0, 10, 0, 0, sp) // virou o mês: a janela vai até 30/04
	e.refresh("m1")
	if got := e.stored("m1"); got != "01-20:a:planned 02-20:a:planned 03-20:a:planned 04-20:a:planned" {
		t.Fatalf("gravadas: %s", got)
	}
}

func TestRefreshFutureNeverTouchesStateRecords(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	// uma feita gravada entre o cálculo e a escrita (ex.: ação durante o job)
	done := Occurrence{TaskID: "m1", DueDate: "2027-01-20", Status: StatusDone, Kind: KindDone, DoneBy: "user-a"}
	if n, err := e.store.PutFuture(ctx, []Occurrence{{TaskID: "m1", DueDate: "2027-01-20", Status: StatusPlanned}}); err != nil || n != 1 {
		t.Fatalf("put: %d %v", n, err)
	}
	e.store.occs[occKey("m1", "2027-01-20")] = done
	if n, err := e.store.PutFuture(ctx, []Occurrence{{TaskID: "m1", DueDate: "2027-01-20", Status: StatusPlanned}}); err != nil || n != 0 {
		t.Fatalf("não sobrescreve: %d %v", n, err)
	}
	if n, err := e.store.DeleteWithStatus(ctx, []Occurrence{done}, StatusPlanned, StatusGhost); err != nil || n != 0 {
		t.Fatalf("não apaga: %d %v", n, err)
	}
	if o, _, _ := e.store.GetOccurrence(ctx, "m1", "2027-01-20"); o.Status != StatusDone {
		t.Fatalf("a feita sumiu: %+v", o)
	}
}

func TestRefreshFutureDeletedTask(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(nil), "2026-12-16")
	e.refresh("m1")
	e.must(e.tasks.SoftDelete(ctx, "m1", "agora"))
	e.refresh("m1")
	if got := e.stored("m1"); got != "" {
		t.Fatalf("excluída não tem gravadas: %s", got)
	}
}

func TestRefreshAll(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(nil), "2026-12-16")
	e.add("c1", every30(), "2026-12-16")
	e.must(e.svc.RefreshAll(ctx))
	if e.stored("m1") == "" || e.stored("c1") == "" {
		t.Fatalf("todas as tarefas: m1=%q c1=%q", e.stored("m1"), e.stored("c1"))
	}
}

func TestResetFutureDropsDelegations(t *testing.T) {
	e := newEnv(t)
	e.add("m1", monthly20(nil), "2026-12-16")
	_, err := e.svc.Delegate(ctx, "m1", "2027-01-20", "user-a")
	e.must(err)
	// o PUT trocou a regra (todo dia 21) e chama ResetFuture
	task := e.task("m1")
	task.MonthDay, task.RuleStart = 21, "2026-12-16"
	task.Version++
	e.must(e.tasks.Update(ctx, task, task.Version-1))
	e.must(e.svc.ResetFuture(ctx, "m1"))
	if o, has, _ := e.store.GetOccurrence(ctx, "m1", "2027-01-20"); has && o.Status == StatusDelegated {
		t.Fatal("o passe da regra antiga deveria sumir")
	}
	if got := e.stored("m1"); got != "12-21:a:planned 01-21:b:planned 02-21:a:planned 03-21:b:planned" {
		t.Fatalf("regra nova: %s", got)
	}
}

func TestRefreshFailureDoesNotFailTheAction(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	e.store.failFuture = errors.New("dynamo fora")
	if _, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil); err != nil {
		t.Fatalf("a ação já foi gravada: %v", err)
	}
	if e.task("t1").LastResolved != "2026-12-16" {
		t.Fatal("a ação deveria ter sido gravada")
	}
}

func TestRefreshFutureStoresArrivedTurn(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil) // vez de B
	e.must(err)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-18", "user-a", nil) // A antecipa a de 18
	e.must(err)
	e.setDay(17)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-17", "user-b", nil) // vez de A
	e.must(err)
	v := e.task("t1").Version
	e.setDay(18) // o job da madrugada: a de 18, feita por A, chegou
	e.refresh("t1")
	if got := e.task("t1"); got.Assignee != "user-b" || got.TurnSynced != "2026-12-18" || got.Version != v+1 {
		t.Fatalf("vez gravada: %+v", got)
	}
	e.refresh("t1")
	if e.task("t1").Version != v+1 {
		t.Fatal("sem mudança, não grava a tarefa")
	}
	if got := e.stored("t1"); !strings.HasPrefix(got, "12-19:b:planned 12-20:a:planned") {
		t.Fatalf("gravadas: %s", got)
	}
}

func TestCompletionGhostsSkipResolvedDates(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16") // concreta 16, de A
	// uma feita já gravada no caminho das fantasmas
	e.store.occs[occKey("c1", "2026-12-20")] = Occurrence{TaskID: "c1", DueDate: "2026-12-20", Status: StatusDone, Kind: KindDone, DoneBy: "user-a", ResolvedDate: "2026-12-16"}
	if got := e.future("c1", "2026-12-24"); got != "18:b:fantasma 21:a:fantasma 23:b:fantasma" {
		t.Fatalf("fantasmas: %s", got)
	}
}

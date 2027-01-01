package occurrences

import (
	"errors"
	"strings"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func TestWindowEnd(t *testing.T) {
	cases := map[string]string{
		"2026-12-22": "2027-03-31",
		"2026-11-30": "2027-02-28",
		"2027-01-31": "2027-04-30",
		"2027-10-01": "2028-01-31",
	}
	for in, want := range cases {
		if got := WindowEnd(d(in)).String(); got != want {
			t.Errorf("WindowEnd(%s) = %s, quer %s", in, got, want)
		}
	}
}

func short(alias string) string { return strings.TrimPrefix(alias, "user-") }

// future resume as ocorrências em aberto depois de hoje, até `to`, como
// "dia:dono[:passada][:fantasma]".
func (e *env) future(id, to string) string {
	e.t.Helper()
	st, err := loadState(e.task(id))
	e.must(err)
	today := e.svc.today()
	recs, err := e.svc.records(ctx, st, today)
	e.must(err)
	var out []string
	for _, sl := range e.svc.slots(st, recs, today, d(to)) {
		if !sl.due.After(today) {
			continue
		}
		s := sl.due.String()[8:] + ":" + short(sl.owner)
		if sl.has {
			s += ":passada"
		}
		if sl.ghost {
			s += ":fantasma"
		}
		out = append(out, s)
	}
	return strings.Join(out, " ")
}

func every2(patch func(*tasks.Input)) tasks.Input {
	return daily(func(i *tasks.Input) {
		i.Interval = 2
		i.RepeatFrom = tasks.RepeatFromCompletion
		if patch != nil {
			patch(i)
		}
	})
}

// Hoje é 16/12 e a de 16/12 é de A: o calendário depois de hoje.
func TestCalendarAlternating(t *testing.T) {
	cases := []struct {
		name string
		act  func(e *env)
		want string
	}{
		{"nada acontece", nil, "17:b 18:a 19:b"},
		{"16 passada para B", func(e *env) { _, err := e.svc.Delegate(ctx, "t1", "2026-12-16", "user-a"); e.must(err) }, "17:a 18:b 19:a"},
		{"A pula 16", func(e *env) { _, err := e.svc.Skip(ctx, "t1", "2026-12-16", "user-a"); e.must(err) }, "17:a 18:b 19:a"},
		{"B faz 16", func(e *env) { _, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil); e.must(err) }, "17:a 18:b 19:a"},
		{"17 passada para A", func(e *env) { _, err := e.svc.Delegate(ctx, "t1", "2026-12-17", "user-b"); e.must(err) }, "17:a:passada 18:b 19:a"},
		{"B antecipa 18", func(e *env) { _, err := e.svc.Complete(ctx, "t1", "2026-12-18", "user-b", nil); e.must(err) }, "17:b 19:a"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e := newEnv(t)
			e.add("t1", daily(nil), "2026-12-16")
			if c.act != nil {
				c.act(e)
			}
			if got := e.future("t1", "2026-12-19"); got != c.want {
				t.Fatalf("\n got %s\nwant %s", got, c.want)
			}
		})
	}
}

func TestCalendarOverdueKeepsTodayAsIs(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	e.setDay(17) // A esqueceu a de 16
	if got := e.today(); got != "t1:2026-12-16:user-a:pending:atrasada | t1:2026-12-17:user-a:pending" {
		t.Fatalf("até hoje, como já é: %s", got)
	}
	if got := e.future("t1", "2026-12-20"); got != "18:b 19:a 20:b" {
		t.Fatalf("depois de hoje: %s", got)
	}
}

func TestCalendarFixed(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	_, err := e.svc.Delegate(ctx, "t1", "2026-12-18", "user-a")
	e.must(err)
	if got := e.future("t1", "2026-12-19"); got != "17:a 18:b:passada 19:a" {
		t.Fatalf("fixa: %s", got)
	}
}

func TestFixedDateFutureActionsWithPendingToday(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-14") // 14 e 15 atrasadas e 16 hoje, todas de A
	occ, err := e.svc.Complete(ctx, "t1", "2026-12-20", "user-a", nil)
	e.must(err)
	if occ.DueDate != "2026-12-20" || occ.ResolvedDate != "2026-12-16" || occ.Kind != KindDone || occ.Assignee != "user-a" {
		t.Fatalf("antecipada = %+v", occ)
	}
	// a vez de hoje não muda; a antecipada entra nas feitas de hoje
	want := "t1:2026-12-14:user-a:pending:atrasada | t1:2026-12-15:user-a:pending:atrasada | t1:2026-12-16:user-a:pending | t1:2026-12-20:user-a:done:por=user-a:20min"
	if got := e.today(); got != want {
		t.Fatalf("\n got %s\nwant %s", got, want)
	}
	if e.task("t1").Assignee != "user-a" {
		t.Fatal("antecipar não muda a vez de hoje")
	}
	_, err = e.svc.Skip(ctx, "t1", "2026-12-21", "user-b")
	e.must(err)
	_, err = e.svc.Delegate(ctx, "t1", "2026-12-22", "user-a")
	e.must(err)
	if got := e.future("t1", "2026-12-23"); got != "17:b 18:a 19:b 22:a:passada 23:b" {
		t.Fatalf("futuro: %s", got)
	}
	// o fim da janela (31/03) vale; depois dele, não
	_, err = e.svc.Skip(ctx, "t1", "2027-03-31", "user-a")
	e.must(err)
	if _, err := e.svc.Complete(ctx, "t1", "2027-04-01", "user-a", nil); !errors.Is(err, ErrNotPending) {
		t.Fatalf("depois da janela: %v", err)
	}
	if _, err := e.svc.Complete(ctx, "t1", "2026-12-20", "user-a", nil); !errors.Is(err, ErrNotPending) {
		t.Fatalf("já antecipada: %v", err)
	}
}

func TestAnticipatedTurnCountsWhenItsDayArrives(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil) // vez de B: 17 B, 18 A, 19 B
	e.must(err)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-18", "user-a", nil) // A antecipa a sua de 18
	e.must(err)
	if e.task("t1").Assignee != "user-b" {
		t.Fatal("antecipar não muda a vez de hoje")
	}
	e.setDay(17)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-17", "user-b", nil) // vez de A
	e.must(err)
	e.setDay(19)
	// a de 18, feita por A, já chegou: a de 19 é de B, como o calendário previa
	if got := e.today(); got != "t1:2026-12-19:user-b:pending" {
		t.Fatalf("dia 19: %s", got)
	}
	// a próxima ação grava a vez que já contava com a antecipada
	_, err = e.svc.Skip(ctx, "t1", "2026-12-19", "user-b")
	e.must(err)
	if got := e.task("t1"); got.Assignee != "user-b" || got.TurnSynced != "2026-12-19" {
		t.Fatalf("vez gravada: %+v", got)
	}
}

func TestCompletionProjection(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16") // concreta hoje, de A
	if got := e.future("c1", "2026-12-22"); got != "18:b:fantasma 20:a:fantasma 22:b:fantasma" {
		t.Fatalf("com a concreta hoje: %s", got)
	}
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // concreta 18, de B
	e.must(err)
	if got := e.future("c1", "2026-12-22"); got != "18:b 20:a:fantasma 22:b:fantasma" {
		t.Fatalf("concreta futura: %s", got)
	}
	e.setDay(19) // a de 18 atrasou: as fantasmas contam de hoje
	if got := e.future("c1", "2026-12-23"); got != "21:a:fantasma 23:b:fantasma" {
		t.Fatalf("atrasada: %s", got)
	}
}

func TestCompletionGhostAcceptsNoAction(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16")
	if _, err := e.svc.Complete(ctx, "c1", "2026-12-18", "user-a", nil); !errors.Is(err, ErrNotPending) {
		t.Errorf("feita: %v", err)
	}
	if _, err := e.svc.Skip(ctx, "c1", "2026-12-18", "user-a"); !errors.Is(err, ErrNotPending) {
		t.Errorf("pular: %v", err)
	}
	if _, err := e.svc.Delegate(ctx, "c1", "2026-12-18", "user-a"); !errors.Is(err, ErrNotPending) {
		t.Errorf("passar: %v", err)
	}
}

func TestCompletionAnticipate(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // concreta 18, de B
	e.must(err)
	// feita hoje: antecipar só a partir de amanhã; passar pode
	if _, err := e.svc.Complete(ctx, "c1", "2026-12-18", "user-b", nil); !errors.Is(err, ErrNotPending) {
		t.Fatalf("antecipar no mesmo dia: %v", err)
	}
	_, err = e.svc.Delegate(ctx, "c1", "2026-12-18", "user-b")
	e.must(err)
	_, err = e.svc.Delegate(ctx, "c1", "2026-12-18", "user-a") // volta para B
	e.must(err)
	e.setDay(17)
	occ, err := e.svc.Complete(ctx, "c1", "2026-12-18", "user-b", nil)
	e.must(err)
	if occ.ResolvedDate != "2026-12-17" || e.task("c1").NextDue != "2026-12-19" {
		t.Fatalf("a próxima conta de hoje: %+v next=%s", occ, e.task("c1").NextDue)
	}
	if got := e.future("c1", "2026-12-23"); got != "19:a 21:b:fantasma 23:a:fantasma" {
		t.Fatalf("depois de antecipar: %s", got)
	}
}

func TestCompletionSkipBeforeDue(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // concreta 18, de B
	e.must(err)
	_, err = e.svc.Skip(ctx, "c1", "2026-12-18", "user-a") // conta da data pulada
	e.must(err)
	if got := e.task("c1").NextDue; got != "2026-12-20" {
		t.Fatalf("próxima = %s, quer 20", got)
	}
	if got := e.future("c1", "2026-12-22"); got != "20:b 22:a:fantasma" {
		t.Fatalf("pular não muda a vez: %s", got)
	}
}

func TestCompletionNeverLandsOnResolvedDate(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // concreta 18
	e.must(err)
	_, err = e.svc.Skip(ctx, "c1", "2026-12-18", "user-a") // concreta 20
	e.must(err)
	e.setDay(17)
	_, err = e.svc.Complete(ctx, "c1", "2026-12-20", "user-b", nil) // concreta 19
	e.must(err)
	e.setDay(18)
	_, err = e.svc.Complete(ctx, "c1", "2026-12-19", "user-a", nil) // 18 + 2 = 20 já está feita
	e.must(err)
	if got := e.task("c1").NextDue; got != "2026-12-21" {
		t.Fatalf("próxima = %s, quer 21", got)
	}
}

// Mudar a regra recomeça a contagem hoje. Se a de hoje já foi resolvida, a
// concreta anda até o primeiro dia livre, em vez de a tarefa sumir.
func TestCompletionRuleChangedOnResolvedDay(t *testing.T) {
	// o que o PUT grava em 16/12: a cada 3 dias, a partir da conclusão
	change := func(e *env) {
		task := e.task("c1")
		task.RepeatFrom, task.Interval = tasks.RepeatFromCompletion, 3
		task.RuleStart, task.SettledThrough, task.NextDue, task.LastResolved = "2026-12-16", "2026-12-15", "2026-12-16", ""
		task.Version++
		e.must(e.tasks.Update(ctx, task, task.Version-1))
		e.must(e.svc.ResetFuture(ctx, "c1"))
	}
	done := func(t *testing.T) *env {
		e := newEnv(t)
		e.add("c1", every2(nil), "2026-12-16")
		_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil)
		e.must(err)
		change(e)
		return e
	}
	check := func(e *env, future, next string) {
		e.t.Helper()
		if got := e.future("c1", "2026-12-21"); got != future {
			e.t.Errorf("futuro = %q, quer %q", got, future)
		}
		e.checkNext("c1", next)
	}

	t.Run("feita hoje", func(t *testing.T) {
		e := done(t)
		check(e, "17:b 20:a:fantasma", "2026-12-17:user-b")
		e.setDay(19) // e continua lá quando o dia chega e passa
		if got := e.today(); got != "c1:2026-12-17:user-b:pending:atrasada" {
			t.Errorf("três dias depois: %s", got)
		}
	})
	t.Run("pulada hoje", func(t *testing.T) {
		e := newEnv(t)
		e.add("c1", every2(nil), "2026-12-16")
		_, err := e.svc.Skip(ctx, "c1", "2026-12-16", "user-a")
		e.must(err)
		change(e)
		check(e, "17:a 20:b:fantasma", "2026-12-17:user-a")
	})
	t.Run("era pela data prevista, com a de amanhã pulada", func(t *testing.T) {
		e := newEnv(t)
		e.add("c1", daily(nil), "2026-12-16")
		_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil)
		e.must(err)
		_, err = e.svc.Skip(ctx, "c1", "2026-12-17", "user-b")
		e.must(err)
		change(e)
		check(e, "18:b 21:a:fantasma", "2026-12-18:user-b")
	})
	t.Run("pular a nova e desfazer", func(t *testing.T) {
		e := done(t)
		_, err := e.svc.Skip(ctx, "c1", "2026-12-17", "user-b")
		e.must(err)
		e.checkNext("c1", "2026-12-20:user-b")
		_, err = e.svc.Undo(ctx, "c1", "2026-12-17")
		e.must(err)
		e.checkNext("c1", "2026-12-17:user-b")
	})
	t.Run("desfazer a de hoje: ela volta, e a de amanhã perde o passe", func(t *testing.T) {
		e := done(t)
		_, err := e.svc.Delegate(ctx, "c1", "2026-12-17", "user-b")
		e.must(err)
		_, err = e.svc.Undo(ctx, "c1", "2026-12-16")
		e.must(err)
		if got := e.today(); got != "c1:2026-12-16:user-b:pending" {
			t.Errorf("hoje: %s", got)
		}
		if o, has, _ := e.store.GetOccurrence(ctx, "c1", "2026-12-17"); has && o.Status == StatusDelegated {
			t.Error("a que deixou de ser concreta perde o passe")
		}
	})
}

func TestCompletionUndoDropsDelegationOfFormerConcrete(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // concreta 18, de B
	e.must(err)
	_, err = e.svc.Delegate(ctx, "c1", "2026-12-18", "user-b") // 18 passa para A
	e.must(err)
	_, err = e.svc.Undo(ctx, "c1", "2026-12-16")
	e.must(err)
	if o, has, _ := e.store.GetOccurrence(ctx, "c1", "2026-12-18"); has && o.Status == StatusDelegated {
		t.Fatal("a que deixou de ser concreta perde o passe")
	}
	if got := e.today(); got != "c1:2026-12-16:user-a:pending" {
		t.Fatalf("a concreta volta a ser 16: %s", got)
	}
	if got := e.future("c1", "2026-12-20"); got != "18:b:fantasma 20:a:fantasma" {
		t.Fatalf("18 volta a ser fantasma: %s", got)
	}
}

func TestTodayItemsCarryActions(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	items, err := e.svc.Today(ctx)
	e.must(err)
	if len(items) != 1 || strings.Join(items[0].Actions, ",") != "complete,delegate,skip" {
		t.Fatalf("itens = %+v", items)
	}
}

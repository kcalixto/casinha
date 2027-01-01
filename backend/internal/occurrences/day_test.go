package occurrences

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// day resume GET /day/:date como "task:due:dono[:fantasma][:ações]".
func (e *env) day(date string) string {
	e.t.Helper()
	items, err := e.svc.Day(ctx, d(date))
	e.must(err)
	var out []string
	for _, it := range items {
		s := fmt.Sprintf("%s:%s:%s", it.TaskID, it.DueDate[8:], short(it.Assignee))
		if it.Ghost {
			s += ":fantasma"
		}
		if len(it.Actions) > 0 {
			s += ":" + strings.Join(it.Actions, ",")
		}
		if it.Status != StatusPending || it.Overdue {
			s += ":" + it.Status
		}
		out = append(out, s)
	}
	return strings.Join(out, " | ")
}

func TestDay(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")                                          // 17 B, 18 A, 19 B
	e.add("c1", every2(func(i *tasks.Input) { i.Title = "Lençol" }), "2026-12-16") // concreta 16 A; 18 B e 20 A fantasmas
	e.must(e.svc.RefreshAll(ctx))
	if got := e.day("2026-12-18"); got != "c1:18:b:fantasma | t1:18:a:complete,delegate,skip" {
		t.Fatalf("18: %s", got)
	}
	_, err := e.svc.Complete(ctx, "t1", "2026-12-17", "user-b", nil) // antecipada: sai do dia 17
	e.must(err)
	_, err = e.svc.Delegate(ctx, "t1", "2026-12-18", "user-a") // 18 passa para B
	e.must(err)
	if got := e.day("2026-12-17"); got != "" {
		t.Fatalf("17: %s", got)
	}
	_, err = e.svc.Complete(ctx, "c1", "2026-12-16", "user-a", nil) // a concreta vira 18, de B
	e.must(err)
	// feita hoje: a concreta futura aceita passar e pular, não feita
	if got := e.day("2026-12-18"); got != "c1:18:b:delegate,skip | t1:18:b:complete,delegate,skip" {
		t.Fatalf("18 depois das ações: %s", got)
	}
	e.setDay(17)
	if got := e.day("2026-12-18"); got != "c1:18:b:complete,delegate,skip | t1:18:b:complete,delegate,skip" {
		t.Fatalf("18 visto no dia 17: %s", got)
	}
	// excluída some
	e.must(e.tasks.SoftDelete(ctx, "c1", "agora"))
	if got := e.day("2026-12-18"); got != "t1:18:b:complete,delegate,skip" {
		t.Fatalf("excluída: %s", got)
	}
}

func TestDayOutsideWindow(t *testing.T) {
	e := newEnv(t)
	for _, date := range []string{"2026-12-15", "2026-12-16", "2027-04-01"} {
		if _, err := e.svc.Day(ctx, d(date)); !errors.Is(err, ErrDayOutOfWindow) {
			t.Errorf("%s: err = %v", date, err)
		}
	}
	if _, err := e.svc.Day(ctx, d("2027-03-31")); err != nil {
		t.Errorf("fim da janela: %v", err)
	}
}

func fmtTotals(ts []Total) string {
	var out []string
	for _, t := range ts {
		out = append(out, fmt.Sprintf("%s:feito=%d/%d,previsto=%d/%d", short(t.User), t.Minutes, t.Count, t.ForecastMinutes, t.ForecastCount))
	}
	return strings.Join(out, " ")
}

func (e *env) forecast(from, to string) string {
	e.t.Helper()
	h, err := e.svc.Hours(ctx, d(from), d(to), true)
	e.must(err)
	for _, total := range h.Totals { // as entradas somam o total de cada pessoa
		var sum Tally
		for _, en := range h.Entries {
			if en.User == total.User {
				sum.add(en.Tally)
			}
		}
		if sum != total.Tally {
			e.t.Errorf("%s: entradas somam %+v, total %+v", total.User, sum, total.Tally)
		}
	}
	return fmtTotals(h.Totals)
}

func TestForecast(t *testing.T) {
	e := newEnv(t)                                                                      // quarta 16/12; semana 14–20
	e.add("t1", daily(nil), "2026-12-16")                                               // 20 min; 16 A, 17 B, 18 A, 19 B, 20 A
	e.add("c1", every2(func(i *tasks.Input) { i.ExpectedDuration = 30 }), "2026-12-16") // 16 A, 18 B e 20 A fantasmas
	e.add("o1", daily(func(i *tasks.Input) {                                            // 10 min, de B, atrasada desde 15
		i.ExpectedDuration, i.AssigneeMode, i.Assignee = 10, tasks.AssigneeFixed, "user-b"
	}), "2026-12-15")
	e.add("x1", daily(nil), "2026-12-16")
	e.must(e.svc.RefreshAll(ctx))
	e.must(e.tasks.SoftDelete(ctx, "x1", "agora")) // excluída: sem previsão

	_, err := e.svc.Complete(ctx, "t1", "2026-12-18", "user-b", nil) // antecipada: feito de B; 19 A, 20 B
	e.must(err)
	_, err = e.svc.Delegate(ctx, "t1", "2026-12-19", "user-a") // 19 passa para B; 20 A
	e.must(err)
	_, err = e.svc.Skip(ctx, "t1", "2026-12-17", "user-b") // pulada não conta
	e.must(err)

	// A: t1 16 e 20 (40) + c1 16 e 20 (60). B: t1 19 (20) + c1 18 (30) + o1 15–20 (60)
	if got := e.forecast("2026-12-14", "2026-12-20"); got != "a:feito=0/0,previsto=100/4 b:feito=20/1,previsto=110/8" {
		t.Fatalf("semana atual: %s", got)
	}
	// semana que vem, só previsto. A: t1 22, 24, 26 (60) + c1 24 (30).
	// B: t1 21, 23, 25, 27 (80) + c1 22, 26 (60) + o1 21–27 (70)
	if got := e.forecast("2026-12-21", "2026-12-27"); got != "a:feito=0/0,previsto=90/4 b:feito=0/0,previsto=210/13" {
		t.Fatalf("semana que vem: %s", got)
	}
	// passado: sem previsto; depois da janela: nada
	if got := e.forecast("2026-12-07", "2026-12-13"); got != "a:feito=0/0,previsto=0/0 b:feito=0/0,previsto=0/0" {
		t.Fatalf("passado: %s", got)
	}
	if got := e.forecast("2027-04-01", "2027-04-30"); got != "a:feito=0/0,previsto=0/0 b:feito=0/0,previsto=0/0" {
		t.Fatalf("depois da janela: %s", got)
	}
	// o mês corta no fim da janela
	if got := e.forecast("2027-03-25", "2027-04-07"); !strings.Contains(got, "b:feito=0/0,previsto=") || strings.Contains(got, "previsto=0/0") {
		t.Fatalf("fim da janela: %s", got)
	}
}

func TestForecastCountsOpenUnplanned(t *testing.T) {
	e := newEnv(t) // quarta 16/12
	in := func(date, who string, minutes int) func(*UnplannedInput) {
		return func(in *UnplannedInput) { in.Date, in.Assignee, in.Duration = date, who, minutes }
	}
	e.unplanned("hoje", in("2026-12-16", "user-a", 40))
	e.unplanned("sabado", in("2026-12-19", "user-b", 15))
	e.unplanned("janeiro", in("2027-01-05", "user-a", 10))
	check := func(what, from, to, want string) {
		t.Helper()
		if got := e.forecast(from, to); got != want {
			t.Errorf("%s: %s, quer %s", what, got, want)
		}
	}
	check("mês atual", "2026-12-01", "2026-12-31", "a:feito=0/0,previsto=40/1 b:feito=0/0,previsto=15/1")
	check("mês que vem", "2027-01-01", "2027-01-31", "a:feito=0/0,previsto=10/1 b:feito=0/0,previsto=0/0")

	e.setDay(17) // a de ontem está atrasada
	check("com atrasada", "2026-12-01", "2026-12-31", "a:feito=0/0,previsto=40/1 b:feito=0/0,previsto=15/1")
	check("semana sem hoje", "2026-12-21", "2026-12-27", "a:feito=0/0,previsto=0/0 b:feito=0/0,previsto=0/0")
	_, err := e.svc.Complete(ctx, "unplanned:hoje", "2026-12-16", "user-b", nil)
	e.must(err)
	check("depois de feita", "2026-12-01", "2026-12-31", "a:feito=0/0,previsto=0/0 b:feito=40/1,previsto=15/1")
}

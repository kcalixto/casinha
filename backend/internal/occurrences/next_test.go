package occurrences

import (
	"errors"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// checkNext confere a próxima, escrita como "due:dono[:atrasada]".
func (e *env) checkNext(id, want string) {
	e.t.Helper()
	n, err := e.svc.Next(ctx, id)
	e.must(err)
	got := n.DueDate + ":" + n.Assignee
	if n.Overdue {
		got += ":atrasada"
	}
	if got != want {
		e.t.Errorf("próxima = %s, quer %s", got, want)
	}
}

func TestNextAlternating(t *testing.T) {
	// feita hoje por user-a: a próxima é a de 17, de user-b
	doneToday := func(t *testing.T) *env {
		e := newEnv(t)
		e.add("t1", daily(nil), "2026-12-16")
		_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
		e.must(err)
		return e
	}

	t.Run("nada feito: a de hoje", func(t *testing.T) {
		e := newEnv(t)
		e.add("t1", daily(nil), "2026-12-16")
		e.checkNext("t1", "2026-12-16:user-a")
	})
	t.Run("feita hoje", func(t *testing.T) {
		doneToday(t).checkNext("t1", "2026-12-17:user-b")
	})
	t.Run("a próxima foi passada", func(t *testing.T) {
		e := doneToday(t)
		_, err := e.svc.Delegate(ctx, "t1", "2026-12-17", "user-b")
		e.must(err)
		e.checkNext("t1", "2026-12-17:user-a")
	})
	t.Run("a próxima foi pulada", func(t *testing.T) {
		e := doneToday(t)
		_, err := e.svc.Skip(ctx, "t1", "2026-12-17", "user-b")
		e.must(err)
		e.checkNext("t1", "2026-12-18:user-b")
	})
}

// Pela data prevista, a atrasada não é a próxima: a de hoje já existe.
func TestNextIgnoresOverdueByDueDate(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-15")
	e.checkNext("t1", "2026-12-16:user-a")
}

// A partir da conclusão, a data seguinte só existe depois de resolver a atrasada.
func TestNextByCompletion(t *testing.T) {
	e := newEnv(t)
	e.add("c1", every2(nil), "2026-12-14")
	e.checkNext("c1", "2026-12-14:user-a:atrasada")
	_, err := e.svc.Complete(ctx, "c1", "2026-12-14", "user-a", nil)
	e.must(err)
	e.checkNext("c1", "2026-12-18:user-b")
}

// A janela de projeção acaba em 31/03/2027.
func TestNextBeyondWindow(t *testing.T) {
	yearly := func(day, month int) tasks.Input {
		return daily(func(i *tasks.Input) { i.Freq, i.MonthDay, i.Month = tasks.FreqYearly, day, month })
	}
	e := newEnv(t)
	e.add("agosto", yearly(10, 8), "2026-12-16")
	e.checkNext("agosto", "2027-08-10:user-a")

	// a única data da janela, no último dia dela, já foi feita: a próxima é a do
	// ano seguinte
	e.add("março", yearly(31, 3), "2026-12-16")
	_, err := e.svc.Complete(ctx, "março", "2027-03-31", "user-a", nil)
	e.must(err)
	e.checkNext("março", "2028-03-31:user-b")

	// a partir da conclusão, a concreta também pode passar da janela
	e.add("ano", every2(func(i *tasks.Input) { i.Freq, i.Interval = tasks.FreqYearly, 1 }), "2026-12-16")
	_, err = e.svc.Complete(ctx, "ano", "2026-12-16", "user-a", nil)
	e.must(err)
	e.checkNext("ano", "2027-12-16:user-b")
}

func TestNextDeletedTask(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	e.must(e.tasks.SoftDelete(ctx, "t1", "agora"))
	for _, id := range []string{"t1", "não-existe"} {
		if _, err := e.svc.Next(ctx, id); !errors.Is(err, tasks.ErrNotFound) {
			t.Errorf("%s: err = %v", id, err)
		}
	}
}

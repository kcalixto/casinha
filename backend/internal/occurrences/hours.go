package occurrences

import (
	"context"
	"fmt"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// Tally é o tempo e quantas vezes: o feito e, com a previsão, o que está em
// aberto.
type Tally struct {
	Minutes int `json:"minutes"`
	Count   int `json:"count"`

	ForecastMinutes int `json:"forecast_minutes,omitempty"`
	ForecastCount   int `json:"forecast_count,omitempty"`
}

// Total é o tempo de uma pessoa num período.
type Total struct {
	User string `json:"user"`
	Tally
}

// Entry é o tempo de uma pessoa numa tarefa. O título e a categoria são os
// atuais da tarefa, mesmo excluída; a imprevista tem os próprios.
type Entry struct {
	User       string `json:"user"`
	TaskID     string `json:"task_id"`
	Title      string `json:"title"`
	CategoryID string `json:"category_id,omitempty"`
	Unplanned  bool   `json:"unplanned,omitempty"`
	Tally
}

// Hours é o tempo de um período: o total de cada pessoa e de onde ele vem.
type Hours struct {
	Totals  []Total
	Entries []Entry
}

// Hours soma, por pessoa e tarefa, as feitas com resolved_date em [from, to]
// (para quem fez) e, com forecast, o que está em aberto até o fim do período.
// Feita de tarefa excluída conta: o tempo foi trabalhado.
func (s *Service) Hours(ctx context.Context, from, to Date, forecast bool) (Hours, error) {
	list, err := s.Tasks.ListAll(ctx)
	if err != nil {
		return Hours{}, fmt.Errorf("hours: %w", err)
	}
	done, err := s.Store.ListDoneBetween(ctx, from, to)
	if err != nil {
		return Hours{}, fmt.Errorf("hours: %w", err)
	}
	byID := make(map[string]tasks.Task, len(list))
	for _, t := range list {
		byID[t.ID] = t
	}
	sum := hoursSum{}
	for _, o := range done {
		if o.Status != StatusDone {
			continue
		}
		what := occEntry(o)
		if t, ok := byID[o.TaskID]; ok { // a imprevista não tem tarefa
			what = taskEntry(t)
		}
		sum.add(o.DoneBy, what, Tally{Minutes: o.Duration, Count: 1})
	}
	if forecast {
		if err := s.addForecast(ctx, sum, list, from, to); err != nil {
			return Hours{}, fmt.Errorf("hours: %w", err)
		}
	}
	return sum.hours(s.Aliases), nil
}

func taskEntry(t tasks.Task) Entry {
	return Entry{TaskID: t.ID, Title: t.Title, CategoryID: t.CategoryID}
}

func occEntry(o Occurrence) Entry {
	return Entry{TaskID: o.TaskID, Title: o.Title, CategoryID: o.CategoryID, Unplanned: o.Unplanned}
}

// hoursSum junta as entradas de um período, por pessoa e tarefa.
type hoursSum map[[2]string]*Entry

// add soma t no tempo de user na tarefa (ou imprevista) what.
func (h hoursSum) add(user string, what Entry, t Tally) {
	key := [2]string{user, what.TaskID}
	if h[key] == nil {
		what.User = user
		h[key] = &what
	}
	h[key].Tally.add(t)
}

// hours devolve as entradas e o total de cada alias, na ordem deles, com zero
// para quem não tem nada.
func (h hoursSum) hours(aliases []string) Hours {
	out := Hours{Entries: []Entry{}}
	for _, a := range aliases {
		total := Total{User: a}
		for _, e := range h {
			if e.User == a {
				total.add(e.Tally)
				out.Entries = append(out.Entries, *e)
			}
		}
		out.Totals = append(out.Totals, total)
	}
	return out
}

func (t *Tally) add(o Tally) {
	t.Minutes += o.Minutes
	t.Count += o.Count
	t.ForecastMinutes += o.ForecastMinutes
	t.ForecastCount += o.ForecastCount
}

// inRange diz se a feita foi resolvida entre from e to (inclusive).
func inRange(o Occurrence, from, to Date) bool {
	return o.ResolvedDate >= from.String() && o.ResolvedDate <= to.String()
}

package occurrences

import (
	"context"
	"errors"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// ErrDayOutOfWindow: o dia pedido não é futuro ou passa do fim da janela.
var ErrDayOutOfWindow = errors.New("dia fora da janela")

// Day devolve as ocorrências previstas num dia futuro (de amanhã ao fim da
// janela), das duas pessoas: as gravadas (concretas e fantasmas), as
// passadas e as imprevistas. A feita antes da hora e a pulada não aparecem.
func (s *Service) Day(ctx context.Context, date Date) ([]Item, error) {
	today := s.today()
	if !date.After(today) || date.After(WindowEnd(today)) {
		return nil, ErrDayOutOfWindow
	}
	list, err := s.Tasks.List(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]tasks.Task, len(list))
	ids := make([]string, 0, len(list))
	for _, t := range list {
		byID[t.ID] = t
		ids = append(ids, t.ID)
	}
	occs, err := s.Store.OccurrencesOn(ctx, date.String(), ids)
	if err != nil {
		return nil, err
	}
	var items []Item
	for _, o := range occs {
		t, active := byID[o.TaskID]
		if !active || !(o.derived() || o.Status == StatusDelegated) {
			continue
		}
		it := itemFor(t, o.DueDate, o.Assignee, StatusPending, false)
		it.Ghost = o.Status == StatusGhost
		if !it.Ghost {
			if it.Actions, err = s.futureActions(ctx, t, today); err != nil {
				return nil, err
			}
		}
		items = append(items, it)
	}
	open, err := s.Store.ListOpenUnplanned(ctx, date.String(), date.String())
	if err != nil {
		return nil, err
	}
	for _, o := range open {
		items = append(items, unplannedItem(o, today))
	}
	sortItems(items)
	return items, nil
}

// futureActions são as ações de uma concreta futura: todas na Data Fixa; na
// Data Subjetiva, Feita só se a tarefa não foi resolvida hoje.
func (s *Service) futureActions(ctx context.Context, t tasks.Task, today Date) ([]string, error) {
	if t.RepeatFrom != tasks.RepeatFromCompletion {
		return allActions, nil
	}
	done, err := s.resolvedToday(ctx, t, today)
	if err != nil {
		return nil, err
	}
	if done {
		return []string{ActionDelegate, ActionSkip}, nil
	}
	return allActions, nil
}

// AddForecast soma em cada total o previsto do período, limitado ao fim da
// janela, pela duração média de cada tarefa e para o dono de cada ocorrência:
//   - se o período contém hoje, as pendentes de hoje e as atrasadas;
//   - de amanhã em diante, as gravadas (concretas e fantasmas) e as passadas.
//
// As imprevistas em aberto entram nos dois casos, pela duração delas.
// A pulada e a feita antes da hora não contam (a feita já está no feito).
func (s *Service) AddForecast(ctx context.Context, totals []Total, from, to Date) error {
	today := s.today()
	if end := WindowEnd(today); to.After(end) {
		to = end
	}
	idx := make(map[string]int, len(totals))
	for i, t := range totals {
		idx[t.User] = i
	}
	add := func(owner string, minutes int) {
		if i, ok := idx[owner]; ok {
			totals[i].ForecastMinutes += minutes
			totals[i].ForecastCount++
		}
	}
	start := today.AddDays(1)
	if from.After(start) {
		start = from
	}
	withToday := !from.After(today) && !to.Before(today)
	if !withToday && start.After(to) {
		return nil
	}
	list, err := s.Tasks.List(ctx)
	if err != nil {
		return err
	}
	openFrom := start.String()
	if withToday {
		openFrom = "" // as de hoje e as atrasadas também
	}
	open, err := s.Store.ListOpenUnplanned(ctx, openFrom, to.String())
	if err != nil {
		return err
	}
	for _, o := range open {
		add(o.Assignee, o.ExpectedDuration)
	}
	for _, t := range list {
		if withToday {
			pending, err := s.pendingItems(ctx, t, today)
			if err != nil {
				return err
			}
			for _, it := range pending {
				add(it.Assignee, t.ExpectedDuration)
			}
		}
		if start.After(to) {
			continue
		}
		occs, err := s.Store.ListBetween(ctx, t.ID, start.String(), to.String())
		if err != nil {
			return err
		}
		for _, o := range occs {
			if o.derived() || o.Status == StatusDelegated {
				add(o.Assignee, t.ExpectedDuration)
			}
		}
	}
	return nil
}

package occurrences

import "context"

// NextOccurrence é a próxima ocorrência de uma tarefa, com o dono dela.
type NextOccurrence struct {
	DueDate  string `json:"due_date"`
	Assignee string `json:"assignee"`
	Overdue  bool   `json:"overdue"`
}

// Next é a próxima ocorrência em aberto da tarefa.
//   - Pela data prevista, a primeira de hoje em diante. Sempre há uma: depois
//     da janela nenhuma data foi resolvida, então basta ir até a primeira de lá.
//   - A partir da conclusão, a concreta, mesmo atrasada: a seguinte só existe
//     quando ela for resolvida.
func (s *Service) Next(ctx context.Context, taskID string) (NextOccurrence, error) {
	t, err := s.Tasks.Get(ctx, taskID)
	if err != nil {
		return NextOccurrence{}, err
	}
	st, err := loadState(t)
	if err != nil {
		return NextOccurrence{}, err
	}
	today := s.today()
	recs, err := s.records(ctx, st, today)
	if err != nil {
		return NextOccurrence{}, err
	}
	to := st.concrete(recs)
	if !st.byCompletion() {
		to = FirstOnOrAfter(t.Input, st.start, WindowEnd(today).AddDays(1))
	}
	for _, sl := range s.slots(st, recs, today, to) {
		overdue := sl.due.Before(today)
		if !overdue || st.byCompletion() {
			return NextOccurrence{DueDate: sl.due.String(), Assignee: sl.owner, Overdue: overdue}, nil
		}
	}
	return NextOccurrence{}, ErrOccurrenceNotFound // não deveria acontecer
}

package occurrences

import (
	"context"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// slot é uma ocorrência em aberto da série: pendente até hoje ou prevista
// depois de hoje.
type slot struct {
	due Date
	// owner é o painel: quem recebeu, se foi passada; senão, natural.
	owner string
	// natural é o dono sem o passe desta data.
	natural string
	// rec é o registro da passada, quando has.
	rec Occurrence
	has bool
	// ghost: previsão da "a partir da conclusão" depois da concreta.
	ghost bool
}

func alternating(t tasks.Task) bool { return t.AssigneeMode == tasks.AssigneeAlternating }

// recordsAfter é de onde a série precisa ler os registros: pela data
// prevista, depois de settled_through; a partir da conclusão, desde a
// concreta (e os futuros, para não cair numa data já resolvida).
func (st state) recordsAfter(today Date) Date {
	if !st.byCompletion() {
		return st.settled
	}
	if st.nextDue.After(today) {
		return today
	}
	return st.nextDue.AddDays(-1)
}

// records lê os registros com estado da tarefa que a série usa. As
// ocorrências futuras gravadas (planned, ghost) ficam de fora: são derivadas.
func (s *Service) records(ctx context.Context, st state, today Date) (map[string]Occurrence, error) {
	list, err := s.Store.ListOccurrences(ctx, st.task.ID, st.recordsAfter(today).String())
	if err != nil {
		return nil, err
	}
	return stateRecords(list), nil
}

func stateRecords(list []Occurrence) map[string]Occurrence {
	recs := make(map[string]Occurrence, len(list))
	for _, o := range list {
		if !o.derived() {
			recs[o.DueDate] = o
		}
	}
	return recs
}

// slots devolve as ocorrências em aberto da série até `to`, em ordem.
//   - Até hoje, como sempre foi: pela data prevista, cada data pendente; a
//     partir da conclusão, a concreta. O dono é quem está na vez (ou quem
//     recebeu o passe).
//   - Depois de hoje, o calendário: pela data prevista, cada data; a partir
//     da conclusão, a concreta e as fantasmas.
func (s *Service) slots(st state, recs map[string]Occurrence, today, to Date) []slot {
	if st.byCompletion() {
		return s.completionSlots(st, recs, today, to)
	}
	return s.dueSlots(st, recs, today, to)
}

func newSlot(due Date, natural string, rec Occurrence, has bool) slot {
	sl := slot{due: due, owner: natural, natural: natural}
	if has && rec.Status == StatusDelegated {
		sl.owner, sl.rec, sl.has = rec.Assignee, rec, true
	}
	return sl
}

// dueSlots: pela data prevista. Depois de hoje, a primeira data supõe que
// cada pendente até hoje é feita pelo dono; daí em diante, data a data, a
// aberta é de quem está na vez e a vez passa para o outro; a passada é de
// quem recebeu e a vez passa para o outro dela; a feita passa a vez para
// quem não fez; a pulada não muda a vez.
func (s *Service) dueSlots(st state, recs map[string]Occurrence, today, to Date) []slot {
	alt := alternating(st.task)
	dates := Dates(st.task.Input, st.start, st.settled.AddDays(1), to)
	vez := s.vezToday(st, recs, today)
	var out []slot
	i, last := 0, ""
	for ; i < len(dates) && !dates[i].After(today); i++ {
		rec, has := recs[dates[i].String()]
		if has && rec.resolved() {
			continue
		}
		sl := newSlot(dates[i], vez, rec, has)
		out = append(out, sl)
		last = sl.owner
	}
	turn := vez
	if alt && last != "" {
		turn = s.other(last)
	}
	for ; i < len(dates); i++ {
		rec, has := recs[dates[i].String()]
		if has && rec.resolved() {
			if alt && rec.Status == StatusDone {
				turn = s.other(rec.DoneBy)
			}
			continue
		}
		sl := newSlot(dates[i], turn, rec, has)
		out = append(out, sl)
		if alt {
			turn = s.other(sl.owner)
		}
	}
	return out
}

// concrete é a data da concreta, a partir da conclusão: next_due ou, se ela
// já foi resolvida, o primeiro dia livre depois dela. Mudar a regra volta
// next_due para hoje, que pode já ter sido feito ou pulado.
func (st state) concrete(recs map[string]Occurrence) Date { return firstFree(st.nextDue, recs) }

// completionSlots: a partir da conclusão. A concreta e, depois dela, as
// fantasmas de intervalo em intervalo, supondo cada uma feita no dia
// previsto. Com a concreta atrasada, as fantasmas contam de hoje.
func (s *Service) completionSlots(st state, recs map[string]Occurrence, today, to Date) []slot {
	t := st.task
	next := st.concrete(recs)
	if next.After(to) {
		return nil
	}
	rec, has := recs[next.String()]
	first := newSlot(next, t.Assignee, rec, has)
	out := []slot{first}
	turn := t.Assignee
	if alternating(t) {
		turn = s.other(first.owner)
	}
	from := next
	if from.Before(today) {
		from = today
	}
	for g := nextAfter(t, from, recs); !g.After(to) && g.After(from); g = nextAfter(t, g, recs) {
		out = append(out, slot{due: g, owner: turn, natural: turn, ghost: true})
		if alternating(t) {
			turn = s.other(turn)
		}
		from = g
	}
	return out
}

// nextAfter é a data seguinte a `from` na "a partir da conclusão": from +
// intervalo, andando um dia enquanto a data já estiver resolvida.
func nextAfter(t tasks.Task, from Date, recs map[string]Occurrence) Date {
	return firstFree(AddInterval(t.Freq, t.Interval, from), recs)
}

// firstFree é `d` ou o primeiro dia depois dele que ainda não foi resolvido.
func firstFree(d Date, recs map[string]Occurrence) Date {
	for recs[d.String()].resolved() {
		d = d.AddDays(1)
	}
	return d
}

// vezToday é a vez de hoje numa alternada pela data prevista: a guardada,
// a não ser que uma feita antecipada já tenha chegado ao dia dela depois da
// última ação (turn_synced). Aí a vez é de quem não fez a mais recente.
func (s *Service) vezToday(st state, recs map[string]Occurrence, today Date) string {
	t := st.task
	vez := t.Assignee
	if !alternating(t) || st.byCompletion() {
		return vez
	}
	latest := ""
	for _, o := range recs {
		if o.Status != StatusDone || o.ResolvedDate >= o.DueDate || o.DueDate <= t.TurnSynced || o.DueDate > today.String() || o.DueDate <= latest {
			continue
		}
		if due, err := ParseDate(o.DueDate); err != nil || !matches(t.Input, st.start, due) {
			continue
		}
		latest, vez = o.DueDate, s.other(o.DoneBy)
	}
	return vez
}

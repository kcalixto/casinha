package occurrences

import (
	"context"
	"errors"
	"sort"
	"time"

	"github.com/kcalixto/casinha/backend/internal/categories"
	"github.com/kcalixto/casinha/backend/internal/tasks"
)

const MaxDuration = 240

var (
	ErrNotPending         = errors.New("esta ocorrência não está pendente")
	ErrOccurrenceNotFound = errors.New("ocorrência não encontrada")
	ErrCannotUndo         = errors.New("não dá mais para desfazer")
	ErrInvalidDuration    = errors.New("duração inválida")
)

// Item é uma linha da Home: pendente (com data prevista) ou feita hoje.
type Item struct {
	TaskID           string `json:"task_id"`
	DueDate          string `json:"due_date"`
	Title            string `json:"title"`
	ExpectedDuration int    `json:"expected_duration"`
	Effort           string `json:"effort"`
	AssigneeMode     string `json:"assignee_mode"`
	// Assignee é o dono da linha (painel).
	Assignee string `json:"assignee"`
	Status   string `json:"status"` // pending | done
	Overdue  bool   `json:"overdue"`
	DoneBy   string `json:"done_by,omitempty"`
	Duration int    `json:"duration,omitempty"`
	// Unplanned: tarefa imprevista (feita avulsa, sem tarefa nem média).
	Unplanned bool `json:"unplanned,omitempty"`
	// CategoryID: a da tarefa, ou a gravada na imprevista ("" = sem).
	CategoryID string `json:"category_id,omitempty"`
}

type Service struct {
	Tasks   tasks.Repository
	Store   Store
	Now     func() time.Time
	Loc     *time.Location
	Aliases []string // os dois aliases
	// Categories confere a categoria da imprevista.
	Categories categories.Repository
	// PageSize do histórico; 0 = DefaultPageSize.
	PageSize int
}

func (s *Service) now() time.Time { return s.Now().In(s.Loc) }
func (s *Service) today() Date    { return DateOf(s.now()) }

func (s *Service) other(alias string) string {
	for _, a := range s.Aliases {
		if a != alias {
			return a
		}
	}
	return alias
}

// state é a leitura do estado de uma tarefa necessária para as regras.
type state struct {
	task    tasks.Task
	start   Date
	settled Date // pela data prevista: tudo até aqui está resolvido
	nextDue Date // a partir da conclusão: a única pendente
}

func loadState(t tasks.Task) (state, error) {
	anchor := t.StartDate
	if t.RuleStart != "" {
		anchor = t.RuleStart
	}
	start, err := ParseDate(anchor)
	if err != nil {
		return state{}, err
	}
	st := state{task: t, start: start, settled: start.AddDays(-1), nextDue: start}
	if t.SettledThrough != "" {
		if st.settled, err = ParseDate(t.SettledThrough); err != nil {
			return state{}, err
		}
	}
	if t.NextDue != "" {
		if st.nextDue, err = ParseDate(t.NextDue); err != nil {
			return state{}, err
		}
	}
	return st, nil
}

func (st state) byCompletion() bool { return st.task.RepeatFrom == tasks.RepeatFromCompletion }

// pendingDates são as datas pendentes até today, com os registros delegados.
func (s *Service) pending(ctx context.Context, st state, today Date) ([]Date, map[string]Occurrence, error) {
	if st.byCompletion() {
		if st.nextDue.After(today) {
			return nil, nil, nil
		}
		occ, has, err := s.Store.GetOccurrence(ctx, st.task.ID, st.nextDue.String())
		if err != nil {
			return nil, nil, err
		}
		recs := map[string]Occurrence{}
		if has {
			if occ.resolved() {
				return nil, nil, nil
			}
			recs[occ.DueDate] = occ
		}
		return []Date{st.nextDue}, recs, nil
	}
	recsList, err := s.Store.ListOccurrences(ctx, st.task.ID, st.settled.String())
	if err != nil {
		return nil, nil, err
	}
	recs := make(map[string]Occurrence, len(recsList))
	for _, o := range recsList {
		recs[o.DueDate] = o
	}
	var out []Date
	for _, d := range Dates(st.task.Input, st.start, st.settled.AddDays(1), today) {
		if o, has := recs[d.String()]; has && o.resolved() {
			continue
		}
		out = append(out, d)
	}
	return out, recs, nil
}

func assigneeOf(t tasks.Task, rec Occurrence, has bool) string {
	if has && rec.Status == StatusDelegated {
		return rec.Assignee
	}
	return t.Assignee
}

// Today devolve as pendentes até hoje (atrasadas incluídas, uma por data) e
// as feitas hoje, das duas pessoas.
func (s *Service) Today(ctx context.Context) ([]Item, error) {
	today := s.today()
	list, err := s.Tasks.List(ctx)
	if err != nil {
		return nil, err
	}
	byID := make(map[string]tasks.Task, len(list))
	var items []Item
	for _, t := range list {
		byID[t.ID] = t
		st, err := loadState(t)
		if err != nil {
			return nil, err
		}
		dates, recs, err := s.pending(ctx, st, today)
		if err != nil {
			return nil, err
		}
		for _, d := range dates {
			rec, has := recs[d.String()]
			items = append(items, itemFor(t, d.String(), assigneeOf(t, rec, has), StatusPending, d.Before(today)))
		}
	}
	resolved, err := s.Store.ListResolvedOn(ctx, today.String())
	if err != nil {
		return nil, err
	}
	for _, o := range resolved {
		if o.Unplanned {
			items = append(items, unplannedItem(o))
			continue
		}
		t, active := byID[o.TaskID]
		if !active || o.Status != StatusDone {
			continue
		}
		it := itemFor(t, o.DueDate, o.Assignee, StatusDone, false)
		it.DoneBy, it.Duration = o.DoneBy, o.Duration
		items = append(items, it)
	}
	sort.Slice(items, func(i, j int) bool {
		a, b := items[i], items[j]
		if a.DueDate != b.DueDate {
			return a.DueDate < b.DueDate
		}
		if a.Title != b.Title {
			return a.Title < b.Title
		}
		return a.TaskID < b.TaskID
	})
	return items, nil
}

func itemFor(t tasks.Task, due, assignee, status string, overdue bool) Item {
	return Item{TaskID: t.ID, CategoryID: t.CategoryID, DueDate: due, Title: t.Title, ExpectedDuration: t.ExpectedDuration, Effort: t.Effort,
		AssigneeMode: t.AssigneeMode, Assignee: assignee, Status: status, Overdue: overdue}
}

// target é uma ocorrência pendente pronta para receber uma ação.
type target struct {
	st   state
	due  Date
	rec  Occurrence // registro existente (delegada), se has
	has  bool
	recs map[string]Occurrence
}

func (s *Service) loadPending(ctx context.Context, taskID, dueStr string) (target, error) {
	t, err := s.Tasks.Get(ctx, taskID)
	if err != nil {
		return target{}, err
	}
	due, err := ParseDate(dueStr)
	if err != nil {
		return target{}, ErrNotPending
	}
	st, err := loadState(t)
	if err != nil {
		return target{}, err
	}
	dates, recs, err := s.pending(ctx, st, s.today())
	if err != nil {
		return target{}, err
	}
	for _, d := range dates {
		if d == due {
			rec, has := recs[due.String()]
			return target{st: st, due: due, rec: rec, has: has, recs: recs}, nil
		}
	}
	return target{}, ErrNotPending
}

func (tg target) snapshot() *Snapshot {
	t := tg.st.task
	snap := &Snapshot{TaskAssignee: t.Assignee, TaskSettledThrough: t.SettledThrough, TaskNextDue: t.NextDue, TaskLastResolved: t.LastResolved}
	if tg.has {
		snap.OccStatus, snap.OccAssignee = tg.rec.Status, tg.rec.Assignee
	}
	return snap
}

// advance atualiza o estado da tarefa depois de resolver tg.due em today.
func (tg target) advance(t *tasks.Task, resolved Occurrence, today Date) {
	t.LastResolved = tg.due.String()
	if tg.st.byCompletion() {
		t.NextDue = AddInterval(t.Freq, t.Interval, today).String()
		return
	}
	tg.recs[resolved.DueDate] = resolved
	settled := tg.st.settled
	for {
		next := FirstOnOrAfter(t.Input, tg.st.start, settled.AddDays(1))
		if next.IsZero() || next.After(today) {
			break
		}
		if o, has := tg.recs[next.String()]; !has || !o.resolved() {
			break
		}
		settled = next
	}
	t.SettledThrough = settled.String()
}

func (s *Service) commit(ctx context.Context, t tasks.Task, occ Occurrence, deleteOcc bool) error {
	prev := t.Version
	t.Version++
	return s.Store.Commit(ctx, t, prev, occ, deleteOcc)
}

func validDuration(d int) bool { return d >= 1 && d <= MaxDuration }

// Complete conclui a ocorrência; by vira o executor. Sem duration, vale a média.
func (s *Service) Complete(ctx context.Context, taskID, due, by string, duration *int) (Occurrence, error) {
	if duration != nil && !validDuration(*duration) {
		return Occurrence{}, ErrInvalidDuration
	}
	tg, err := s.loadPending(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	dur := t.ExpectedDuration
	if duration != nil {
		dur = *duration
	}
	now, today := s.now(), s.today()
	occ := Occurrence{
		TaskID: t.ID, DueDate: tg.due.String(), Status: StatusDone,
		Assignee: assigneeOf(t, tg.rec, tg.has),
		DoneBy:   by, Duration: dur, Effort: t.Effort, Title: t.Title, Kind: KindDone,
		ResolvedBy: by, ResolvedDate: today.String(), ResolvedAt: now.Format(time.RFC3339),
		Prev: tg.snapshot(),
	}
	if t.AssigneeMode == tasks.AssigneeAlternating {
		t.Assignee = s.other(by) // a vez vai para quem não fez
	}
	tg.advance(&t, occ, today)
	return occ, s.commit(ctx, t, occ, false)
}

// Skip pula a ocorrência (não conta horas, não muda a vez).
func (s *Service) Skip(ctx context.Context, taskID, due, by string) (Occurrence, error) {
	tg, err := s.loadPending(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	now, today := s.now(), s.today()
	occ := Occurrence{
		TaskID: t.ID, DueDate: tg.due.String(), Status: StatusSkipped,
		Assignee:   assigneeOf(t, tg.rec, tg.has),
		ResolvedBy: by, ResolvedDate: today.String(), ResolvedAt: now.Format(time.RFC3339),
		Prev: tg.snapshot(),
	}
	tg.advance(&t, occ, today)
	return occ, s.commit(ctx, t, occ, false)
}

// Delegate passa a ocorrência para a outra pessoa. Passar de volta para o
// responsável da tarefa apaga o registro.
func (s *Service) Delegate(ctx context.Context, taskID, due, _ string) (Occurrence, error) {
	tg, err := s.loadPending(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	to := s.other(assigneeOf(t, tg.rec, tg.has))
	occ := Occurrence{TaskID: t.ID, DueDate: tg.due.String(), Status: StatusDelegated, Assignee: to}
	if to == t.Assignee {
		occ.Status = StatusPending
		return occ, s.commit(ctx, t, occ, true)
	}
	return occ, s.commit(ctx, t, occ, false)
}

func (s *Service) loadResolved(ctx context.Context, taskID, due string) (tasks.Task, Occurrence, error) {
	t, err := s.Tasks.Get(ctx, taskID)
	if err != nil {
		return tasks.Task{}, Occurrence{}, err
	}
	occ, has, err := s.Store.GetOccurrence(ctx, taskID, due)
	if err != nil {
		return tasks.Task{}, Occurrence{}, err
	}
	if !has || !occ.resolved() {
		return tasks.Task{}, Occurrence{}, ErrOccurrenceNotFound
	}
	return t, occ, nil
}

// AdjustDuration troca o tempo de uma ocorrência feita.
func (s *Service) AdjustDuration(ctx context.Context, taskID, due string, duration int) (Occurrence, error) {
	if !validDuration(duration) {
		return Occurrence{}, ErrInvalidDuration
	}
	if IsUnplanned(taskID) {
		return s.adjustUnplanned(ctx, taskID, due, duration)
	}
	t, occ, err := s.loadResolved(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	if occ.Status != StatusDone {
		return Occurrence{}, ErrOccurrenceNotFound
	}
	occ.Duration = duration
	return occ, s.commit(ctx, t, occ, false)
}

// Undo desfaz uma resolução (feita ou pulada), de qualquer data.
//   - A última da tarefa (last_resolved) restaura tudo: vez, next_due,
//     last_resolved e settled_through.
//   - Uma mais antiga só reabre aquela ocorrência: pela data prevista, volta
//     a ficar pendente se ainda pertence à regra atual; a partir da conclusão
//     (ou fora da regra), a resolução só some. A vez não muda.
func (s *Service) Undo(ctx context.Context, taskID, due string) (Occurrence, error) {
	if IsUnplanned(taskID) {
		return s.undoUnplanned(ctx, taskID, due)
	}
	t, occ, err := s.loadResolved(ctx, taskID, due)
	if err != nil {
		return Occurrence{}, err
	}
	if occ.Prev == nil {
		return Occurrence{}, ErrCannotUndo
	}
	st, err := loadState(t)
	if err != nil {
		return Occurrence{}, err
	}
	d, err := ParseDate(due)
	if err != nil {
		return Occurrence{}, ErrOccurrenceNotFound
	}
	p := occ.Prev
	restored := Occurrence{TaskID: taskID, DueDate: due, Status: p.OccStatus, Assignee: p.OccAssignee}
	remove := p.OccStatus == ""

	if t.LastResolved == due {
		t.Assignee, t.NextDue, t.LastResolved = p.TaskAssignee, p.TaskNextDue, p.TaskLastResolved
		settled := st.start.AddDays(-1)
		if p.TaskSettledThrough != "" {
			if settled, err = ParseDate(p.TaskSettledThrough); err != nil {
				return Occurrence{}, err
			}
		}
		// não esconde uma mais antiga que já foi reaberta
		if st.settled.Before(settled) {
			settled = st.settled
		}
		t.SettledThrough = settled.String()
	} else if !st.byCompletion() && matches(t.Input, st.start, d) {
		if prev := d.AddDays(-1); prev.Before(st.settled) {
			t.SettledThrough = prev.String()
		}
	} else {
		remove = true // não volta a ficar pendente
	}

	if remove {
		restored.Status, restored.Assignee = StatusPending, t.Assignee
		return restored, s.commit(ctx, t, restored, true)
	}
	return restored, s.commit(ctx, t, restored, false)
}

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

// Ações aceitas por uma ocorrência em aberto.
const (
	ActionComplete = "complete"
	ActionDelegate = "delegate"
	ActionSkip     = "skip"
	ActionDelete   = "delete" // só na imprevista
)

// allActions são as ações de uma pendente até hoje ou de uma concreta.
var allActions = []string{ActionComplete, ActionDelegate, ActionSkip}

// Item é uma linha da Home: pendente (com data prevista), prevista ou feita.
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
	// Unplanned: tarefa imprevista (avulsa, sem tarefa nem média).
	Unplanned bool `json:"unplanned,omitempty"`
	// CategoryID: a da tarefa, ou a gravada na imprevista ("" = sem).
	CategoryID string `json:"category_id,omitempty"`
	// Ghost: previsão da "a partir da conclusão", só leitura.
	Ghost bool `json:"ghost,omitempty"`
	// Actions são as ações aceitas pela linha em aberto.
	Actions []string `json:"actions,omitempty"`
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
	nextDue Date // a partir da conclusão: de onde sai a concreta (concrete)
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

// Today devolve as pendentes até hoje (atrasadas incluídas, uma por data) e
// as feitas hoje, das duas pessoas (as antecipadas também). As imprevistas
// entram nos dois casos.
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
		pending, err := s.pendingItems(ctx, t, today)
		if err != nil {
			return nil, err
		}
		items = append(items, pending...)
	}
	// as abertas antes das resolvidas: uma concluída entre as duas leituras vem
	// nas duas, e não some da lista
	open, err := s.Store.ListOpenUnplanned(ctx, "", today.String())
	if err != nil {
		return nil, err
	}
	resolved, err := s.Store.ListResolvedOn(ctx, today.String())
	if err != nil {
		return nil, err
	}
	done := map[string]bool{}
	for _, o := range resolved {
		if o.Unplanned {
			done[o.TaskID] = true
			items = append(items, unplannedItem(o, today))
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
	for _, o := range open {
		if !done[o.TaskID] {
			items = append(items, unplannedItem(o, today))
		}
	}
	sortItems(items)
	return items, nil
}

// pendingItems são as pendentes da tarefa até hoje.
func (s *Service) pendingItems(ctx context.Context, t tasks.Task, today Date) ([]Item, error) {
	st, err := loadState(t)
	if err != nil {
		return nil, err
	}
	recs, err := s.records(ctx, st, today)
	if err != nil {
		return nil, err
	}
	var out []Item
	for _, sl := range s.slots(st, recs, today, today) {
		it := itemFor(t, sl.due.String(), sl.owner, StatusPending, sl.due.Before(today))
		it.Actions = allActions
		out = append(out, it)
	}
	return out, nil
}

func sortItems(items []Item) {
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
}

func itemFor(t tasks.Task, due, assignee, status string, overdue bool) Item {
	return Item{TaskID: t.ID, CategoryID: t.CategoryID, DueDate: due, Title: t.Title, ExpectedDuration: t.ExpectedDuration, Effort: t.Effort,
		AssigneeMode: t.AssigneeMode, Assignee: assignee, Status: status, Overdue: overdue}
}

// target é uma ocorrência em aberto pronta para receber uma ação.
type target struct {
	st    state
	due   Date
	slot  slot
	recs  map[string]Occurrence
	today Date
}

// loadPending acha a ocorrência em aberto que aceita a ação:
//   - até hoje, qualquer pendente;
//   - depois de hoje, até o fim da janela: pela data prevista, qualquer data
//     em aberto; a partir da conclusão, só a concreta, e Feita não no mesmo
//     dia de uma resolução (a próxima cairia na data recém-feita).
func (s *Service) loadPending(ctx context.Context, taskID, dueStr, action string) (target, error) {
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
	today := s.today()
	if due.After(WindowEnd(today)) {
		return target{}, ErrNotPending
	}
	recs, err := s.records(ctx, st, today)
	if err != nil {
		return target{}, err
	}
	for _, sl := range s.slots(st, recs, today, due) {
		if sl.due != due {
			continue
		}
		if sl.ghost {
			return target{}, ErrNotPending
		}
		if st.byCompletion() && due.After(today) && action == ActionComplete {
			done, err := s.resolvedToday(ctx, t, today)
			if err != nil {
				return target{}, err
			}
			if done {
				return target{}, ErrNotPending
			}
		}
		return target{st: st, due: due, slot: sl, recs: recs, today: today}, nil
	}
	return target{}, ErrNotPending
}

// resolvedToday diz se a última resolução da tarefa aconteceu hoje.
func (s *Service) resolvedToday(ctx context.Context, t tasks.Task, today Date) (bool, error) {
	if t.LastResolved == "" {
		return false, nil
	}
	o, has, err := s.Store.GetOccurrence(ctx, t.ID, t.LastResolved)
	if err != nil {
		return false, err
	}
	return has && o.resolved() && o.ResolvedDate == today.String(), nil
}

func (tg target) snapshot() *Snapshot {
	t := tg.st.task
	snap := &Snapshot{TaskAssignee: t.Assignee, TaskSettledThrough: t.SettledThrough, TaskNextDue: t.NextDue,
		TaskLastResolved: t.LastResolved, TaskTurnSynced: t.TurnSynced}
	if tg.slot.has {
		snap.OccStatus, snap.OccAssignee = tg.slot.rec.Status, tg.slot.rec.Assignee
	}
	return snap
}

// syncTurn grava a vez de hoje (com as antecipadas que já chegaram) antes
// de uma ação numa alternada pela data prevista.
func (s *Service) syncTurn(t *tasks.Task, tg target) {
	if tg.st.byCompletion() || !alternating(*t) {
		return
	}
	t.Assignee = s.vezToday(tg.st, tg.recs, tg.today)
	t.TurnSynced = tg.today.String()
}

// advance atualiza o estado da tarefa depois de resolver tg.due. A partir da
// conclusão, a próxima conta de `from` e nunca cai numa data já resolvida.
func (s *Service) advance(t *tasks.Task, tg target, resolved Occurrence, from Date) {
	t.LastResolved = tg.due.String()
	tg.recs[resolved.DueDate] = resolved
	if tg.st.byCompletion() {
		t.NextDue = nextAfter(*t, from, tg.recs).String()
		return
	}
	settled := tg.st.settled
	for {
		next := FirstOnOrAfter(t.Input, tg.st.start, settled.AddDays(1))
		if next.IsZero() || next.After(tg.today) {
			break
		}
		if o, has := tg.recs[next.String()]; !has || !o.resolved() {
			break
		}
		settled = next
	}
	t.SettledThrough = settled.String()
}

func (s *Service) commit(ctx context.Context, t tasks.Task, changes ...Change) error {
	prev := t.Version
	t.Version++
	return s.Store.Commit(ctx, t, prev, changes...)
}

func validDuration(d int) bool { return d >= 1 && d <= MaxDuration }

// Complete conclui a ocorrência; by vira o executor. Sem duration, vale a média.
// Antecipar (data futura) conta as horas hoje.
func (s *Service) Complete(ctx context.Context, taskID, due, by string, duration *int) (Occurrence, error) {
	if duration != nil && !validDuration(*duration) {
		return Occurrence{}, ErrInvalidDuration
	}
	if IsUnplanned(taskID) {
		return s.completeUnplanned(ctx, taskID, due, by, duration)
	}
	tg, err := s.loadPending(ctx, taskID, due, ActionComplete)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	dur := t.ExpectedDuration
	if duration != nil {
		dur = *duration
	}
	now, today := s.now(), tg.today
	occ := Occurrence{
		TaskID: t.ID, DueDate: tg.due.String(), Status: StatusDone,
		Assignee: tg.slot.owner,
		DoneBy:   by, Duration: dur, Effort: t.Effort, Title: t.Title, Kind: KindDone,
		ResolvedBy: by, ResolvedDate: today.String(), ResolvedAt: now.Format(time.RFC3339),
		Prev: tg.snapshot(),
	}
	s.syncTurn(&t, tg)
	// a vez vai para quem não fez; a antecipada pela data prevista só conta
	// na vez quando a data dela chegar
	if alternating(t) && (tg.st.byCompletion() || !tg.due.After(today)) {
		t.Assignee = s.other(by)
	}
	s.advance(&t, tg, occ, today)
	if err := s.commit(ctx, t, Change{Occ: occ}); err != nil {
		return Occurrence{}, err
	}
	s.refresh(ctx, t.ID)
	return occ, nil
}

// Skip pula a ocorrência (não conta horas, não muda a vez). A partir da
// conclusão, a próxima conta de hoje ou da data pulada, a que for mais tarde.
func (s *Service) Skip(ctx context.Context, taskID, due, by string) (Occurrence, error) {
	tg, err := s.loadPending(ctx, taskID, due, ActionSkip)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	now, today := s.now(), tg.today
	occ := Occurrence{
		TaskID: t.ID, DueDate: tg.due.String(), Status: StatusSkipped,
		Assignee:   tg.slot.owner,
		ResolvedBy: by, ResolvedDate: today.String(), ResolvedAt: now.Format(time.RFC3339),
		Prev: tg.snapshot(),
	}
	s.syncTurn(&t, tg)
	from := today
	if tg.due.After(from) {
		from = tg.due
	}
	s.advance(&t, tg, occ, from)
	if err := s.commit(ctx, t, Change{Occ: occ}); err != nil {
		return Occurrence{}, err
	}
	s.refresh(ctx, t.ID)
	return occ, nil
}

// Delegate passa a ocorrência para a outra pessoa. Passar de volta para o
// dono apaga o registro.
func (s *Service) Delegate(ctx context.Context, taskID, due, _ string) (Occurrence, error) {
	if IsUnplanned(taskID) {
		return s.delegateUnplanned(ctx, taskID, due)
	}
	tg, err := s.loadPending(ctx, taskID, due, ActionDelegate)
	if err != nil {
		return Occurrence{}, err
	}
	t := tg.st.task
	s.syncTurn(&t, tg)
	occ := Occurrence{TaskID: t.ID, DueDate: tg.due.String(), Status: StatusDelegated, Assignee: s.other(tg.slot.owner)}
	if tg.slot.has {
		occ.Status, occ.Assignee = StatusPending, tg.slot.natural
	}
	if err := s.commit(ctx, t, Change{Occ: occ, Delete: tg.slot.has}); err != nil {
		return Occurrence{}, err
	}
	s.refresh(ctx, t.ID)
	return occ, nil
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
	return occ, s.commit(ctx, t, Change{Occ: occ})
}

// Undo desfaz uma resolução (feita ou pulada), de qualquer data.
//   - A última da tarefa (last_resolved) restaura tudo: vez, next_due,
//     last_resolved e settled_through. A partir da conclusão, a concreta
//     que deixa de ser concreta perde o passe.
//   - Uma mais antiga só reabre aquela ocorrência: pela data prevista, volta
//     a ficar pendente se ainda pertence à regra atual; a partir da conclusão
//     (ou fora da regra), a resolução só some, a não ser que a contagem tenha
//     recomeçado nela: aí ela volta a ser a concreta. A vez não muda.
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

	var extra []Change
	last := t.LastResolved == due
	if st.byCompletion() {
		recs, err := s.records(ctx, st, s.today())
		if err != nil {
			return Occurrence{}, err
		}
		former := st.concrete(recs)
		walkedPast := !d.Before(st.nextDue) && d.Before(former) // a concreta tinha andado por cima desta
		if o := recs[former.String()]; o.Status == StatusDelegated && (last || walkedPast) {
			extra = append(extra, Change{Occ: o, Delete: true})
		}
	}
	if last {
		t.Assignee, t.NextDue, t.LastResolved, t.TurnSynced = p.TaskAssignee, p.TaskNextDue, p.TaskLastResolved, p.TaskTurnSynced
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
	}
	if err := s.commit(ctx, t, append([]Change{{Occ: restored, Delete: remove}}, extra...)...); err != nil {
		return Occurrence{}, err
	}
	s.refresh(ctx, t.ID)
	return restored, nil
}

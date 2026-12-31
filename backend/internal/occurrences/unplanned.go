package occurrences

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/kcalixto/casinha/backend/internal/categories"
	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// UnplannedPrefix abre o task_id das tarefas imprevistas.
const UnplannedPrefix = "unplanned:"

var errUnplannedExists = errors.New("imprevista já existe")

// unplannedActions são as ações da imprevista pendente. Sem próxima vez,
// pular seria o mesmo que excluir.
var unplannedActions = []string{ActionComplete, ActionDelegate, ActionDelete}

// IsUnplanned diz se o task_id é de uma tarefa imprevista.
func IsUnplanned(taskID string) bool { return strings.HasPrefix(taskID, UnplannedPrefix) }

// UnplannedInput é o corpo do POST /unplanned.
type UnplannedInput struct {
	Title    string `json:"title"`
	Date     string `json:"date"` // YYYY-MM-DD, de hoje ao fim da janela
	Duration int    `json:"duration"`
	Effort   string `json:"effort"`
	Assignee string `json:"assignee"` // quem faz
	// CategoryID é obrigatória.
	CategoryID string `json:"category_id"`
}

// CreateUnplanned cadastra uma tarefa imprevista: um afazer avulso, sem
// tarefa nem série, que nasce pendente. Erros de validação vêm como
// tasks.FieldErrors.
func (s *Service) CreateUnplanned(ctx context.Context, id string, in UnplannedInput) (Occurrence, error) {
	fe := tasks.FieldErrors{}
	title, msg := tasks.CheckTitle(in.Title)
	if msg != "" {
		fe["title"] = msg
	}
	today := s.today()
	end := WindowEnd(today)
	date, err := ParseDate(in.Date)
	switch {
	case err != nil:
		fe["date"] = "Escolha a data."
	case date.Before(today):
		fe["date"] = "A data não pode ser no passado."
	case date.After(end):
		fe["date"] = "A data vai até " + end.t.Format("02/01/2006") + "."
	}
	if !validDuration(in.Duration) {
		fe["duration"] = "A duração vai de 1 a 240 minutos."
	}
	if !slices.Contains([]string{tasks.EffortLight, tasks.EffortMedium, tasks.EffortHeavy}, in.Effort) {
		fe["effort"] = "Escolha o esforço."
	}
	if !slices.Contains(s.Aliases, in.Assignee) {
		fe["assignee"] = "Escolha quem faz."
	}
	if ok, err := s.categoryExists(ctx, in.CategoryID); err != nil {
		return Occurrence{}, err
	} else if !ok {
		fe["category_id"] = tasks.MsgCategory
	}
	if len(fe) > 0 {
		return Occurrence{}, fe
	}
	occ := pendingUnplanned(Occurrence{
		TaskID: UnplannedPrefix + id, DueDate: date.String(), Assignee: in.Assignee,
		Title: title, Effort: in.Effort, ExpectedDuration: in.Duration, CategoryID: in.CategoryID,
	})
	return occ, s.Store.PutUnplanned(ctx, occ, nil)
}

func (s *Service) categoryExists(ctx context.Context, id string) (bool, error) {
	if id == "" {
		return false, nil
	}
	_, err := s.Categories.Get(ctx, id)
	if errors.Is(err, categories.ErrNotFound) {
		return false, nil
	}
	return err == nil, err
}

// pendingUnplanned é a imprevista no formato de pendente: como nasce e como
// volta ao desfazer.
func pendingUnplanned(o Occurrence) Occurrence {
	return Occurrence{
		TaskID: o.TaskID, DueDate: o.DueDate, Status: StatusPending, Assignee: o.Assignee,
		Title: o.Title, Effort: o.Effort, ExpectedDuration: o.expected(), CategoryID: o.CategoryID,
		Unplanned: true, Kind: KindOpen, ResolvedAt: o.DueDate,
	}
}

// expected é a duração prevista da imprevista. As de quando ela já nascia
// feita não têm o campo: vale o tempo que contou.
func (o Occurrence) expected() int {
	if o.ExpectedDuration == 0 {
		return o.Duration
	}
	return o.ExpectedDuration
}

// loadUnplanned lê a imprevista; wrong é o erro se ela não está em status.
func (s *Service) loadUnplanned(ctx context.Context, taskID, due, status string, wrong error) (Occurrence, error) {
	occ, has, err := s.Store.GetOccurrence(ctx, taskID, due)
	switch {
	case err != nil:
		return Occurrence{}, err
	case !has || !occ.Unplanned:
		return Occurrence{}, ErrOccurrenceNotFound
	case occ.Status != status:
		return Occurrence{}, wrong
	}
	return occ, nil
}

func (s *Service) completeUnplanned(ctx context.Context, taskID, due, by string, duration *int) (Occurrence, error) {
	prev, err := s.loadUnplanned(ctx, taskID, due, StatusPending, ErrNotPending)
	if err != nil {
		return Occurrence{}, err
	}
	now := s.now()
	occ := prev
	occ.Status, occ.Kind = StatusDone, KindDone
	occ.DoneBy, occ.Duration = by, prev.ExpectedDuration
	if duration != nil {
		occ.Duration = *duration
	}
	occ.ResolvedBy, occ.ResolvedDate, occ.ResolvedAt = by, DateOf(now).String(), now.Format(time.RFC3339)
	return occ, s.Store.PutUnplanned(ctx, occ, &prev)
}

func (s *Service) delegateUnplanned(ctx context.Context, taskID, due string) (Occurrence, error) {
	prev, err := s.loadUnplanned(ctx, taskID, due, StatusPending, ErrNotPending)
	if err != nil {
		return Occurrence{}, err
	}
	occ := prev
	occ.Assignee = s.other(prev.Assignee)
	return occ, s.Store.PutUnplanned(ctx, occ, &prev)
}

func (s *Service) adjustUnplanned(ctx context.Context, taskID, due string, duration int) (Occurrence, error) {
	prev, err := s.loadUnplanned(ctx, taskID, due, StatusDone, tasks.ErrConflict)
	if err != nil {
		return Occurrence{}, err
	}
	occ := prev
	occ.Duration = duration
	return occ, s.Store.PutUnplanned(ctx, occ, &prev)
}

// undoUnplanned volta a feita a pendente, na data e com a pessoa de antes.
func (s *Service) undoUnplanned(ctx context.Context, taskID, due string) (Occurrence, error) {
	prev, err := s.loadUnplanned(ctx, taskID, due, StatusDone, ErrCannotUndo)
	if err != nil {
		return Occurrence{}, err
	}
	occ := pendingUnplanned(prev)
	return occ, s.Store.PutUnplanned(ctx, occ, &prev)
}

// DeleteUnplanned apaga a imprevista de vez, pendente ou feita. status é como
// quem apaga a viu: se mudou, tasks.ErrConflict (senão, excluir a pendente numa
// tela velha apagaria a feita da outra pessoa). Ocorrência de tarefa não se
// apaga: ErrOccurrenceNotFound.
func (s *Service) DeleteUnplanned(ctx context.Context, taskID, due, status string) error {
	if !IsUnplanned(taskID) {
		return ErrOccurrenceNotFound
	}
	return s.Store.DeleteUnplanned(ctx, taskID, due, status)
}

func unplannedItem(o Occurrence, today Date) Item {
	it := Item{TaskID: o.TaskID, DueDate: o.DueDate, Title: o.Title, ExpectedDuration: o.expected(), Effort: o.Effort, Assignee: o.Assignee,
		Status: o.Status, DoneBy: o.DoneBy, Duration: o.Duration, Unplanned: true, CategoryID: o.CategoryID}
	if o.Status == StatusPending {
		it.Overdue = o.DueDate < today.String()
		it.Actions = unplannedActions
	}
	return it
}

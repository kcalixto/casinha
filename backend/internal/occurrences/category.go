package occurrences

import (
	"context"
	"errors"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// CategoryUsage conta o que usa a categoria: tarefas (inclusive excluídas,
// que continuam no histórico) e imprevistas (feitas e pendentes).
func (s *Service) CategoryUsage(ctx context.Context, categoryID string) (int, error) {
	ts, occs, err := s.categoryContent(ctx, categoryID)
	return len(ts) + len(occs), err
}

func (s *Service) categoryContent(ctx context.Context, categoryID string) ([]tasks.Task, []Occurrence, error) {
	all, err := s.Tasks.ListAll(ctx)
	if err != nil {
		return nil, nil, err
	}
	var ts []tasks.Task
	for _, t := range all {
		if t.CategoryID == categoryID {
			ts = append(ts, t)
		}
	}
	occs, err := s.Store.ListUnplannedByCategory(ctx, categoryID)
	return ts, occs, err
}

// MoveCategory passa para `to` tudo o que usa `from` e devolve quantos
// itens mudaram. Não é transacional: se falhar no meio, repetir termina.
func (s *Service) MoveCategory(ctx context.Context, from, to string) (int, error) {
	ts, occs, err := s.categoryContent(ctx, from)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, t := range ts {
		switch err := s.Tasks.SetCategory(ctx, t.ID, from, to); {
		case err == nil:
			n++
		case !errors.Is(err, tasks.ErrConflict): // conflito: a tarefa mudou de categoria no meio; fica como está
			return 0, err
		}
	}
	for _, o := range occs {
		// a lista vem do índice, que demora um pouco a atualizar: muda o
		// registro de agora, não a cópia
		prev, has, err := s.Store.GetOccurrence(ctx, o.TaskID, o.DueDate)
		if err != nil {
			return 0, err
		}
		if !has || prev.CategoryID != from {
			continue
		}
		moved := prev
		moved.CategoryID = to
		switch err := s.Store.PutUnplanned(ctx, moved, &prev); {
		case err == nil:
			n++
		case !errors.Is(err, tasks.ErrConflict): // conflito: mudou de estado no meio; fica como está
			return 0, err
		}
	}
	return n, nil
}

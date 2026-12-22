package occurrences

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// staleLookback é quantos dias para trás o refresh procura futuras que já
// venceram (o job roda todo dia; a folga cobre dias em que ele falhou).
const staleLookback = 7

// RefreshFuture deixa gravadas as ocorrências da tarefa de amanhã até o fim
// da janela: a concreta (planned) e as fantasmas (ghost), com o dono de cada
// data. Apaga as que sobraram (vencidas, de outra regra, de tarefa
// excluída). Grava antes de apagar e nunca toca num registro com estado.
// Numa alternada pela data prevista, também grava a vez de hoje quando uma
// antecipada chegou ao dia dela. Devolve quantas ocorrências escreveu.
func (s *Service) RefreshFuture(ctx context.Context, taskID string) (int, error) {
	t, err := s.Tasks.Get(ctx, taskID)
	if errors.Is(err, tasks.ErrNotFound) {
		return s.refreshTask(ctx, taskID, nil)
	}
	if err != nil {
		return 0, err
	}
	return s.refreshTask(ctx, taskID, &t)
}

// RefreshAll é o job diário: refaz o futuro de todas as tarefas ativas. As
// excluídas perderam as futuras no DELETE.
func (s *Service) RefreshAll(ctx context.Context) error {
	began := time.Now()
	list, err := s.Tasks.List(ctx)
	if err != nil {
		return err
	}
	var errs []error
	writes := 0
	for _, t := range list {
		n, err := s.refreshTask(ctx, t.ID, &t)
		writes += n
		if err != nil {
			errs = append(errs, fmt.Errorf("task %s: %w", t.ID, err))
		}
	}
	slog.Info("refresh all", "tasks", len(list), "writes", writes, "failed", len(errs), "ms", time.Since(began).Milliseconds())
	return errors.Join(errs...)
}

// ResetFuture é o refresh depois de mudar a regra de repetição: os passes de
// datas futuras eram da regra antiga e somem.
func (s *Service) ResetFuture(ctx context.Context, taskID string) error {
	list, err := s.Store.ListOccurrences(ctx, taskID, s.today().String())
	if err != nil {
		return err
	}
	var drop []Occurrence
	for _, o := range list {
		if o.Status == StatusDelegated {
			drop = append(drop, o)
		}
	}
	if _, err := s.Store.DeleteWithStatus(ctx, drop, StatusDelegated); err != nil {
		return err
	}
	_, err = s.RefreshFuture(ctx, taskID)
	return err
}

// refresh roda o RefreshFuture depois de uma ação. Falha só vai para o log:
// a ação já foi gravada, e o job da madrugada refaz tudo.
func (s *Service) refresh(ctx context.Context, taskID string) {
	if _, err := s.RefreshFuture(ctx, taskID); err != nil {
		slog.Error("refresh future", "task", taskID, "err", err)
	}
}

// refreshTask: t nil = tarefa excluída (só apaga).
func (s *Service) refreshTask(ctx context.Context, taskID string, t *tasks.Task) (int, error) {
	began := time.Now()
	today := s.today()
	from := today.AddDays(-staleLookback)
	var st state
	if t != nil {
		var err error
		if st, err = loadState(*t); err != nil {
			return 0, err
		}
		if after := st.recordsAfter(today); after.Before(from) {
			from = after
		}
	}
	list, err := s.Store.ListOccurrences(ctx, taskID, from.String())
	if err != nil {
		return 0, err
	}
	var want []Occurrence
	if t != nil {
		recs := stateRecordsAfter(list, st.recordsAfter(today))
		if err := s.storeTurn(ctx, &st, recs, today); err != nil {
			return 0, err
		}
		want = s.evaluateFuture(st, recs, today)
	}
	put, del := diffFuture(list, want)
	written, err := s.Store.PutFuture(ctx, put)
	if err != nil {
		return written, err
	}
	deleted, err := s.Store.DeleteWithStatus(ctx, del, StatusPlanned, StatusGhost)
	n := written + deleted
	if n > 0 || err != nil {
		slog.Info("refresh future", "task", taskID, "writes", n, "ms", time.Since(began).Milliseconds())
	}
	return n, err
}

// stateRecordsAfter são os registros com estado depois de `after`.
func stateRecordsAfter(list []Occurrence, after Date) map[string]Occurrence {
	recs := map[string]Occurrence{}
	for _, o := range list {
		if !o.derived() && o.DueDate > after.String() {
			recs[o.DueDate] = o
		}
	}
	return recs
}

// storeTurn grava a vez de hoje quando ela mudou sem ação (uma antecipada
// chegou ao dia dela), para a lista de tarefas e o formulário mostrarem a
// vez certa. Conflito de versão = uma ação acabou de gravar a vez.
func (s *Service) storeTurn(ctx context.Context, st *state, recs map[string]Occurrence, today Date) error {
	t := st.task
	if !alternating(t) || st.byCompletion() {
		return nil
	}
	vez := s.vezToday(*st, recs, today)
	if vez == t.Assignee {
		return nil
	}
	t.Assignee, t.TurnSynced = vez, today.String()
	prev := t.Version
	t.Version++
	if err := s.Tasks.Update(ctx, t, prev); err != nil && !errors.Is(err, tasks.ErrConflict) && !errors.Is(err, tasks.ErrNotFound) {
		return err
	}
	st.task = t
	return nil
}

// evaluateFuture são as ocorrências futuras que devem estar gravadas: as
// datas em aberto de amanhã ao fim da janela sem registro com estado.
func (s *Service) evaluateFuture(st state, recs map[string]Occurrence, today Date) []Occurrence {
	at := s.now().Format(time.RFC3339)
	var out []Occurrence
	for _, sl := range s.slots(st, recs, today, WindowEnd(today)) {
		if !sl.due.After(today) || sl.has {
			continue
		}
		status := StatusPlanned
		if sl.ghost {
			status = StatusGhost
		}
		out = append(out, Occurrence{TaskID: st.task.ID, DueDate: sl.due.String(), Status: status, Assignee: sl.owner, GeneratedAt: at})
	}
	return out
}

// diffFuture compara as futuras gravadas (em list) com as desejadas: grava
// as novas ou mudadas e apaga as que sobraram.
func diffFuture(list, want []Occurrence) (put, del []Occurrence) {
	have := map[string]Occurrence{}
	for _, o := range list {
		if o.derived() {
			have[o.DueDate] = o
		}
	}
	for _, w := range want {
		h, ok := have[w.DueDate]
		delete(have, w.DueDate)
		if ok && h.Status == w.Status && h.Assignee == w.Assignee {
			continue
		}
		put = append(put, w)
	}
	for _, h := range have {
		del = append(del, h)
	}
	sort.Slice(del, func(i, j int) bool { return del[i].DueDate < del[j].DueDate })
	return put, del
}

package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"time"
	_ "time/tzdata" // provided.al2023 não garante /usr/share/zoneinfo

	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// saoPaulo é o fuso da casa: define o "hoje" de start_date e os timestamps.
var saoPaulo = mustLoadLocation("America/Sao_Paulo")

func mustLoadLocation(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		panic(err)
	}
	return loc
}

func (h handlers) nowSP() time.Time { return h.Now().In(saoPaulo) }

func internalError(c *gin.Context, msg string, err error) {
	slog.Error(msg, "err", err)
	c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
}

func (h handlers) listUsers(c *gin.Context) {
	us, err := h.Users.List(c.Request.Context())
	if err != nil {
		internalError(c, "listar usuários", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"users": us})
}

func (h handlers) listTasks(c *gin.Context) {
	ts, err := h.Tasks.List(c.Request.Context())
	if err != nil {
		internalError(c, "listar tarefas", err)
		return
	}
	if ts == nil {
		ts = []tasks.Task{}
	}
	c.JSON(http.StatusOK, gin.H{"tasks": ts})
}

// bindInput lê e valida o corpo; já respondeu 400 quando devolve false.
func (h handlers) bindInput(c *gin.Context) (tasks.Input, bool) {
	var in tasks.Input
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "corpo inválido"})
		return in, false
	}
	cats, err := h.Categories.List(c.Request.Context())
	if err != nil {
		internalError(c, "listar categorias", err)
		return in, false
	}
	categoryIDs := make([]string, len(cats))
	for i, cat := range cats {
		categoryIDs[i] = cat.ID
	}
	if err := in.Validate(h.Auth.Aliases(), categoryIDs); err != nil {
		var fe tasks.FieldErrors
		if errors.As(err, &fe) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "dados inválidos", "fields": fe})
			return in, false
		}
		internalError(c, "validar tarefa", err)
		return in, false
	}
	return in, true
}

func (h handlers) createTask(c *gin.Context) {
	in, ok := h.bindInput(c)
	if !ok {
		return
	}
	now := h.nowSP()
	ts := now.Format(time.RFC3339)
	t := tasks.Task{
		ID:        h.NewID(),
		Input:     in,
		StartDate: now.Format(time.DateOnly),
		CreatedBy: auth.Alias(c),
		CreatedAt: ts,
		UpdatedAt: ts,
		Version:   1,
	}
	if err := h.Tasks.Create(c.Request.Context(), t); err != nil {
		internalError(c, "criar tarefa", err)
		return
	}
	h.refreshFuture(c, t.ID, false)
	h.notifyTaskCreated(c, t)
	c.JSON(http.StatusCreated, gin.H{"task": t})
}

func (h handlers) getTask(c *gin.Context) {
	t, err := h.Tasks.Get(c.Request.Context(), c.Param("id"))
	if errors.Is(err, tasks.ErrNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "tarefa não encontrada"})
		return
	}
	if err != nil {
		internalError(c, "ler tarefa", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"task": t})
}

// nextOccurrence é a próxima vez da tarefa, na folha da aba Tarefas.
func (h handlers) nextOccurrence(c *gin.Context) {
	next, err := h.service().Next(c.Request.Context(), c.Param("id"))
	if errors.Is(err, tasks.ErrNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "tarefa não encontrada"})
		return
	}
	if err != nil {
		internalError(c, "próxima ocorrência", err)
		return
	}
	c.JSON(http.StatusOK, next)
}

func (h handlers) updateTask(c *gin.Context) {
	in, ok := h.bindInput(c)
	if !ok {
		return
	}
	ctx := c.Request.Context()
	t, err := h.Tasks.Get(ctx, c.Param("id"))
	reset := false
	if err == nil {
		now := h.nowSP()
		// regra de repetição nova recomeça a contagem: as atrasadas da
		// regra antiga somem e a série vale a partir de hoje
		if reset = tasks.ScheduleChanged(t.Input, in); reset {
			t.SettledThrough = now.AddDate(0, 0, -1).Format(time.DateOnly)
			t.NextDue = now.Format(time.DateOnly)
			t.RuleStart = t.NextDue
			t.LastResolved = "" // Desfazer restauraria a contagem da regra antiga
		}
		// vez escolhida à mão vale como está hoje: as antecipadas que já
		// chegaram ao dia delas não mudam mais essa vez
		if in.Assignee != t.Assignee || in.AssigneeMode != t.AssigneeMode {
			t.TurnSynced = now.Format(time.DateOnly)
		}
		t.Input = in
		t.UpdatedAt = now.Format(time.RFC3339)
		prev := t.Version
		t.Version++
		err = h.Tasks.Update(ctx, t, prev)
	}
	if errors.Is(err, tasks.ErrNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "tarefa não encontrada"})
		return
	}
	if errors.Is(err, tasks.ErrConflict) {
		c.JSON(http.StatusConflict, gin.H{"error": "a tarefa mudou enquanto você editava; abra de novo"})
		return
	}
	if err != nil {
		internalError(c, "editar tarefa", err)
		return
	}
	h.refreshFuture(c, t.ID, reset)
	c.JSON(http.StatusOK, gin.H{"task": t})
}

// deleteTask é exclusão virtual: grava deleted_at e o item continua na tabela.
func (h handlers) deleteTask(c *gin.Context) {
	id := c.Param("id")
	err := h.Tasks.SoftDelete(c.Request.Context(), id, h.nowSP().Format(time.RFC3339))
	if errors.Is(err, tasks.ErrNotFound) {
		c.JSON(http.StatusNotFound, gin.H{"error": "tarefa não encontrada"})
		return
	}
	if err != nil {
		internalError(c, "excluir tarefa", err)
		return
	}
	h.refreshFuture(c, id, false) // excluída: apaga as futuras
	c.Status(http.StatusNoContent)
}

// refreshFuture refaz as ocorrências futuras gravadas depois de uma escrita
// na tarefa, antes da resposta (a Lambda congela depois de responder). Com
// reset (regra nova), os passes futuros da regra antiga somem. Falha só vai
// para o log: o job da madrugada refaz.
func (h handlers) refreshFuture(c *gin.Context, id string, reset bool) {
	svc := h.service()
	var err error
	if reset {
		err = svc.ResetFuture(c.Request.Context(), id)
	} else {
		_, err = svc.RefreshFuture(c.Request.Context(), id)
	}
	if err != nil {
		slog.Error("refresh future", "task", id, "err", err)
	}
}

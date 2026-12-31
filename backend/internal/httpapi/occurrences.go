package httpapi

import (
	"errors"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/occurrences"
	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func (h handlers) service() *occurrences.Service { return NewService(h.Deps) }

// NewService monta o serviço de ocorrências com as dependências da API. O
// job agendado usa o mesmo.
func NewService(d Deps) *occurrences.Service {
	now := d.Now
	if now == nil {
		now = time.Now
	}
	return &occurrences.Service{Tasks: d.Tasks, Store: d.Occurrences, Now: now, Loc: saoPaulo, Aliases: d.Auth.Aliases(),
		Categories: d.Categories}
}

// day lista o previsto num dia futuro (de amanhã ao fim da janela), no
// formato do /today.
func (h handlers) day(c *gin.Context) {
	date, err := occurrences.ParseDate(c.Param("date"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "informe a data como AAAA-MM-DD"})
		return
	}
	items, err := h.service().Day(c.Request.Context(), date)
	if errors.Is(err, occurrences.ErrDayOutOfWindow) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "dia fora da janela: de amanhã até o fim do 3º mês"})
		return
	}
	if err != nil {
		slog.Error("day", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	if items == nil {
		items = []occurrences.Item{}
	}
	c.JSON(http.StatusOK, gin.H{"date": date.String(), "occurrences": items})
}

func (h handlers) today(c *gin.Context) {
	items, err := h.service().Today(c.Request.Context())
	if err != nil {
		slog.Error("today", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	if items == nil {
		items = []occurrences.Item{}
	}
	c.JSON(http.StatusOK, gin.H{"date": h.nowSP().Format("2006-01-02"), "occurrences": items})
}

func (h handlers) history(c *gin.Context) {
	f := occurrences.HistoryFilter{By: c.Query("by"), Unplanned: c.Query("unplanned") == "1",
		Categories: strings.FieldsFunc(c.Query("category"), func(r rune) bool { return r == ',' })}
	if f.By != "" && !slices.Contains(h.Auth.Aliases(), f.By) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "pessoa desconhecida"})
		return
	}
	if f.By != "" && f.Unplanned {
		c.JSON(http.StatusBadRequest, gin.H{"error": "use um filtro só"})
		return
	}
	items, next, err := h.service().History(c.Request.Context(), f, c.Query("cursor"))
	if errors.Is(err, occurrences.ErrInvalidCursor) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "cursor inválido"})
		return
	}
	if err != nil {
		slog.Error("history", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": items, "next_cursor": next})
}

// maxHoursSpan é o maior intervalo aceito em /hours (um mês de 31 dias).
const maxHoursSpan = 31

func (h handlers) hours(c *gin.Context) {
	from, errFrom := occurrences.ParseDate(c.Query("from"))
	to, errTo := occurrences.ParseDate(c.Query("to"))
	if errFrom != nil || errTo != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "informe from e to como AAAA-MM-DD"})
		return
	}
	if to.Before(from) || !to.Before(from.AddDays(maxHoursSpan)) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "período inválido"})
		return
	}
	svc := h.service()
	totals, err := svc.Hours(c.Request.Context(), from, to)
	if err == nil && c.Query("forecast") == "1" {
		err = svc.AddForecast(c.Request.Context(), totals, from, to)
	}
	if err != nil {
		slog.Error("hours", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"from": from.String(), "to": to.String(), "totals": totals})
}

type durationBody struct {
	Duration *int `json:"duration"`
}

// bindDuration lê {duration} opcional; corpo vazio vale como sem duração.
func bindDuration(c *gin.Context) (*int, bool) {
	var body durationBody
	if c.Request.ContentLength != 0 {
		if err := c.ShouldBindJSON(&body); err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "duração inválida"})
			return nil, false
		}
	}
	return body.Duration, true
}

func (h handlers) occurrenceAction(c *gin.Context) {
	svc, ctx := h.service(), c.Request.Context()
	taskID, due, alias := c.Param("taskId"), c.Param("due"), auth.Alias(c)
	var (
		occ occurrences.Occurrence
		err error
	)
	switch c.Param("action") {
	case "complete":
		dur, ok := bindDuration(c)
		if !ok {
			return
		}
		occ, err = svc.Complete(ctx, taskID, due, alias, dur)
	case "skip":
		occ, err = svc.Skip(ctx, taskID, due, alias)
	case "delegate":
		occ, err = svc.Delegate(ctx, taskID, due, alias)
	case "undo":
		occ, err = svc.Undo(ctx, taskID, due)
	default:
		c.JSON(http.StatusNotFound, gin.H{"error": "ação desconhecida"})
		return
	}
	h.occurrenceResult(c, occ, err)
}

func (h handlers) adjustDuration(c *gin.Context) {
	dur, ok := bindDuration(c)
	if !ok {
		return
	}
	if dur == nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "informe a duração"})
		return
	}
	occ, err := h.service().AdjustDuration(c.Request.Context(), c.Param("taskId"), c.Param("due"), *dur)
	h.occurrenceResult(c, occ, err)
}

func (h handlers) occurrenceResult(c *gin.Context, occ occurrences.Occurrence, err error) {
	switch {
	case err == nil:
		c.JSON(http.StatusOK, gin.H{"occurrence": occ})
	case errors.Is(err, occurrences.ErrInvalidDuration):
		c.JSON(http.StatusBadRequest, gin.H{"error": "a duração vai de 1 a 240 minutos"})
	case errors.Is(err, tasks.ErrNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "tarefa não encontrada"})
	case errors.Is(err, occurrences.ErrOccurrenceNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "ocorrência não encontrada"})
	case errors.Is(err, occurrences.ErrNotPending):
		c.JSON(http.StatusConflict, gin.H{"error": "esta tarefa não está pendente"})
	case errors.Is(err, occurrences.ErrCannotUndo):
		c.JSON(http.StatusConflict, gin.H{"error": "não dá mais para desfazer"})
	case errors.Is(err, tasks.ErrConflict):
		c.JSON(http.StatusConflict, gin.H{"error": "a tarefa mudou agora há pouco; tente de novo"})
	default:
		slog.Error("occurrence", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
	}
}

// deleteUnplanned apaga de vez uma tarefa imprevista. ?status= é o estado que
// a pessoa viu; 409 se mudou. Ocorrência de tarefa não se apaga: 404.
func (h handlers) deleteUnplanned(c *gin.Context) {
	if err := h.service().DeleteUnplanned(c.Request.Context(), c.Param("taskId"), c.Param("due"), c.Query("status")); err != nil {
		h.occurrenceResult(c, occurrences.Occurrence{}, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// createUnplanned cadastra uma tarefa imprevista, pendente (POST /unplanned).
func (h handlers) createUnplanned(c *gin.Context) {
	var in occurrences.UnplannedInput
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "corpo inválido"})
		return
	}
	occ, err := h.service().CreateUnplanned(c.Request.Context(), h.NewID(), in)
	var fe tasks.FieldErrors
	switch {
	case errors.As(err, &fe):
		c.JSON(http.StatusBadRequest, gin.H{"error": "dados inválidos", "fields": fe})
	case err != nil:
		slog.Error("unplanned", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
	default:
		c.JSON(http.StatusCreated, gin.H{"occurrence": occ})
	}
}

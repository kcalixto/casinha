package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/push"
	"github.com/kcalixto/casinha/backend/internal/tasks"
	"github.com/kcalixto/casinha/backend/internal/users"
)

// TaskNotifier avisa a outra pessoa de uma tarefa nova (push.Notifier).
type TaskNotifier interface {
	TaskCreated(ctx context.Context, creator users.User, title string)
}

// subscriptionBody é o PushSubscription.toJSON() do navegador.
type subscriptionBody struct {
	Endpoint string `json:"endpoint"`
	Keys     struct {
		P256dh string `json:"p256dh"`
		Auth   string `json:"auth"`
	} `json:"keys"`
}

func (h handlers) subscribe(c *gin.Context) {
	var b subscriptionBody
	if err := c.ShouldBindJSON(&b); err != nil || !strings.HasPrefix(b.Endpoint, "https://") || b.Keys.P256dh == "" || b.Keys.Auth == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "inscrição inválida"})
		return
	}
	err := h.Push.Save(c.Request.Context(), push.Subscription{
		Endpoint:  b.Endpoint,
		User:      auth.Alias(c),
		P256dh:    b.Keys.P256dh,
		Auth:      b.Keys.Auth,
		CreatedAt: h.nowSP().Format(time.RFC3339),
	})
	if err != nil {
		internalError(c, "gravar inscrição", err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h handlers) unsubscribe(c *gin.Context) {
	var b subscriptionBody
	if err := c.ShouldBindJSON(&b); err != nil || b.Endpoint == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "informe o endpoint"})
		return
	}
	if err := h.Push.Delete(c.Request.Context(), b.Endpoint); err != nil {
		internalError(c, "apagar inscrição", err)
		return
	}
	c.Status(http.StatusNoContent)
}

// notifyTaskCreated roda antes da resposta: a Lambda congela depois de
// responder, então um envio em goroutine poderia nunca sair.
func (h handlers) notifyTaskCreated(c *gin.Context, t tasks.Task) {
	if h.Notifier == nil {
		return
	}
	creator, err := h.Users.Get(c.Request.Context(), t.CreatedBy)
	if err != nil {
		slog.Error("push: quem cadastrou", "alias", t.CreatedBy, "err", err)
		creator = users.User{ID: t.CreatedBy, Name: t.CreatedBy}
	}
	h.Notifier.TaskCreated(c.Request.Context(), creator, t.Title)
}

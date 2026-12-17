// Package push guarda as inscrições de web push e envia o aviso de tarefa
// nova. Cada inscrição é de um aparelho (endpoint) e pertence a um alias.
package push

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/kcalixto/casinha/backend/internal/users"
)

// Subscription é um PushSubscription do navegador, com o dono.
type Subscription struct {
	Endpoint  string `dynamodbav:"endpoint"`
	User      string `dynamodbav:"user"`
	P256dh    string `dynamodbav:"p256dh"`
	Auth      string `dynamodbav:"auth"`
	CreatedAt string `dynamodbav:"created_at,omitempty"`
}

// Message é o payload que o service worker (frontend/public/sw.js) lê.
type Message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	URL   string `json:"url"`
}

type Repository interface {
	// Save grava ou substitui a inscrição do endpoint (troca de dono incluída).
	Save(ctx context.Context, s Subscription) error
	// Delete apaga a inscrição; endpoint inexistente não é erro.
	Delete(ctx context.Context, endpoint string) error
	List(ctx context.Context) ([]Subscription, error)
}

// Sender entrega um payload a um aparelho e devolve o status HTTP do
// serviço de push.
type Sender interface {
	Send(ctx context.Context, s Subscription, payload []byte) (int, error)
}

// DefaultTimeout limita o envio inteiro: ele roda antes da resposta HTTP,
// porque a Lambda congela depois de responder.
const DefaultTimeout = 4 * time.Second

type Notifier struct {
	Subs    Repository
	Sender  Sender
	Timeout time.Duration // 0 = DefaultTimeout
}

// TaskCreated avisa os aparelhos de quem não cadastrou. Inscrição que o
// serviço de push dá como inexistente (404/410) é apagada; qualquer outra
// falha só vai para o log: o aviso nunca derruba o cadastro.
func (n *Notifier) TaskCreated(ctx context.Context, creator users.User, title string) {
	subs, err := n.Subs.List(ctx)
	if err != nil {
		slog.Error("push: listar inscrições", "err", err)
		return
	}
	payload, _ := json.Marshal(Message{Title: "Casinha", Body: creator.Name + " cadastrou: " + title, URL: "/tarefas"})
	timeout := n.Timeout
	if timeout == 0 {
		timeout = DefaultTimeout
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	var wg sync.WaitGroup
	for _, s := range subs {
		if s.User == creator.ID {
			continue
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			n.deliver(ctx, s, payload)
		}()
	}
	wg.Wait()
}

func (n *Notifier) deliver(ctx context.Context, s Subscription, payload []byte) {
	status, err := n.Sender.Send(ctx, s, payload)
	switch {
	case err != nil:
		slog.Error("push: envio", "user", s.User, "err", err)
	case status == http.StatusNotFound || status == http.StatusGone:
		if err := n.Subs.Delete(ctx, s.Endpoint); err != nil {
			slog.Error("push: apagar inscrição expirada", "user", s.User, "err", err)
		}
	case status >= 300:
		slog.Error("push: serviço recusou", "user", s.User, "status", status)
	}
}

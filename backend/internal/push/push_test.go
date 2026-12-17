package push

import (
	"context"
	"encoding/json"
	"errors"
	"sort"
	"sync"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/users"
)

var ctx = context.Background()

type sent struct {
	endpoint string
	msg      Message
}

type fakeSender struct {
	mu     sync.Mutex
	sent   []sent
	status map[string]int   // endpoint → status (padrão 201)
	errs   map[string]error // endpoint → erro de rede
}

func (f *fakeSender) Send(_ context.Context, sub Subscription, payload []byte) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var m Message
	if err := json.Unmarshal(payload, &m); err != nil {
		return 0, err
	}
	f.sent = append(f.sent, sent{sub.Endpoint, m})
	if err := f.errs[sub.Endpoint]; err != nil {
		return 0, err
	}
	if s, ok := f.status[sub.Endpoint]; ok {
		return s, nil
	}
	return 201, nil
}

func (f *fakeSender) endpoints() []string {
	var out []string
	for _, s := range f.sent {
		out = append(out, s.endpoint)
	}
	sort.Strings(out)
	return out
}

func sub(endpoint, user string) Subscription {
	return Subscription{Endpoint: endpoint, User: user, P256dh: "p-" + endpoint, Auth: "a-" + endpoint}
}

func TestMemoryRepositoryUpsertByEndpoint(t *testing.T) {
	repo := NewMemoryRepository()
	for _, s := range []Subscription{sub("https://e/1", "user-a"), sub("https://e/2", "user-b"), sub("https://e/1", "user-b")} {
		if err := repo.Save(ctx, s); err != nil {
			t.Fatal(err)
		}
	}
	all, _ := repo.List(ctx)
	if len(all) != 2 {
		t.Fatalf("inscrições = %+v", all)
	}
	for _, s := range all {
		if s.Endpoint == "https://e/1" && s.User != "user-b" {
			t.Fatalf("o mesmo aparelho com outro alias troca de dono: %+v", s)
		}
	}
	if err := repo.Delete(ctx, "https://e/1"); err != nil {
		t.Fatal(err)
	}
	if err := repo.Delete(ctx, "https://nao-existe"); err != nil {
		t.Fatal(err)
	}
	if all, _ := repo.List(ctx); len(all) != 1 || all[0].Endpoint != "https://e/2" {
		t.Fatalf("depois de apagar = %+v", all)
	}
}

func TestTaskCreatedGoesOnlyToTheOtherPerson(t *testing.T) {
	repo := NewMemoryRepository()
	for _, s := range []Subscription{sub("https://a/phone", "user-a"), sub("https://b/phone", "user-b"), sub("https://b/tablet", "user-b")} {
		_ = repo.Save(ctx, s)
	}
	sender := &fakeSender{}
	n := &Notifier{Subs: repo, Sender: sender}
	n.TaskCreated(ctx, users.User{ID: "user-a", Name: "Ana"}, "Limpar a geladeira")

	if got := sender.endpoints(); len(got) != 2 || got[0] != "https://b/phone" || got[1] != "https://b/tablet" {
		t.Fatalf("enviou para %v", got)
	}
	want := Message{Title: "Casinha", Body: "Ana cadastrou: Limpar a geladeira", URL: "/tarefas"}
	if sender.sent[0].msg != want {
		t.Fatalf("mensagem = %+v, quer %+v", sender.sent[0].msg, want)
	}
}

func TestTaskCreatedDropsGoneSubscriptionsAndSwallowsErrors(t *testing.T) {
	repo := NewMemoryRepository()
	for _, s := range []Subscription{sub("https://b/gone", "user-b"), sub("https://b/expired", "user-b"), sub("https://b/flaky", "user-b"), sub("https://b/500", "user-b"), sub("https://b/ok", "user-b")} {
		_ = repo.Save(ctx, s)
	}
	sender := &fakeSender{
		status: map[string]int{"https://b/gone": 410, "https://b/expired": 404, "https://b/500": 500},
		errs:   map[string]error{"https://b/flaky": errors.New("rede")},
	}
	(&Notifier{Subs: repo, Sender: sender}).TaskCreated(ctx, users.User{ID: "user-a", Name: "Ana"}, "Lixo")

	if len(sender.sent) != 5 {
		t.Fatalf("tentou %d envios", len(sender.sent))
	}
	all, _ := repo.List(ctx)
	var left []string
	for _, s := range all {
		left = append(left, s.Endpoint)
	}
	sort.Strings(left)
	if len(left) != 3 || left[0] != "https://b/500" || left[1] != "https://b/flaky" || left[2] != "https://b/ok" {
		t.Fatalf("404/410 apagam, o resto fica: %v", left)
	}
}

func TestTaskCreatedWithoutSubscriptions(t *testing.T) {
	sender := &fakeSender{}
	(&Notifier{Subs: NewMemoryRepository(), Sender: sender}).TaskCreated(ctx, users.User{ID: "user-a", Name: "Ana"}, "Lixo")
	if len(sender.sent) != 0 {
		t.Fatal("sem inscrição não envia nada")
	}
}

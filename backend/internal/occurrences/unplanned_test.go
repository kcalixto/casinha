package occurrences

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func unplannedIn(patch func(*UnplannedInput)) UnplannedInput {
	in := UnplannedInput{Title: "  Lavar o tapete ", Date: "2026-12-16", Duration: 40, Effort: tasks.EffortHeavy, Assignee: "user-a", CategoryID: "cat-2"}
	if patch != nil {
		patch(&in)
	}
	return in
}

// unplanned cadastra "unplanned:<id>": 40 min, de user-a, para 16/12.
func (e *env) unplanned(id string, patch func(*UnplannedInput)) Occurrence {
	e.t.Helper()
	occ, err := e.svc.CreateUnplanned(ctx, id, unplannedIn(patch))
	e.must(err)
	return occ
}

func onDate(date string) func(*UnplannedInput) { return func(in *UnplannedInput) { in.Date = date } }

// u1 é a imprevista de quase todos os testes.
const u1 = "unplanned:u1"

func TestCreateUnplannedIsPending(t *testing.T) {
	e := newEnv(t)
	occ := e.unplanned("u1", nil)
	want := Occurrence{
		TaskID: u1, DueDate: "2026-12-16", Status: StatusPending, Assignee: "user-a", ExpectedDuration: 40,
		Effort: tasks.EffortHeavy, Title: "Lavar o tapete", ResolvedAt: "2026-12-16", Kind: KindOpen, Unplanned: true, CategoryID: "cat-2",
	}
	if occ != want {
		t.Fatalf("occ = %+v\nwant  %+v", occ, want)
	}
	if got, has, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); !has || got != want {
		t.Fatalf("gravada = %+v (%v)", got, has)
	}
	if !IsUnplanned(occ.TaskID) || IsUnplanned("t1") {
		t.Fatal("IsUnplanned")
	}
	// o resolved_at da pendente é só para o índice
	if b, _ := json.Marshal(occ); strings.Contains(string(b), "resolved_at") || !strings.Contains(string(b), `"expected_duration":40`) {
		t.Fatalf("json = %s", b)
	}
}

func TestCreateUnplannedDateLimits(t *testing.T) {
	e := newEnv(t) // 16/12: a janela vai até 31/03
	for date, want := range map[string]string{
		"2026-12-16": "",
		"2027-03-31": "",
		"2026-12-15": "A data não pode ser no passado.",
		"2027-04-01": "A data vai até 31/03/2027.",
		"16/12/2026": "Escolha a data.",
		"":           "Escolha a data.",
	} {
		_, err := e.svc.CreateUnplanned(ctx, "d"+date, unplannedIn(onDate(date)))
		var fe tasks.FieldErrors
		errors.As(err, &fe)
		if fe["date"] != want || (want == "") != (err == nil) {
			t.Errorf("%q: err = %v, quer %q", date, err, want)
		}
	}
}

func TestCreateUnplannedValidation(t *testing.T) {
	e := newEnv(t)
	cases := map[string]struct {
		patch func(*UnplannedInput)
		msg   string
	}{
		"title":       {func(in *UnplannedInput) { in.Title = "   " }, "Dê um nome à tarefa."},
		"duration":    {func(in *UnplannedInput) { in.Duration = 241 }, "A duração vai de 1 a 240 minutos."},
		"effort":      {func(in *UnplannedInput) { in.Effort = "x" }, "Escolha o esforço."},
		"assignee":    {func(in *UnplannedInput) { in.Assignee = "user-c" }, "Escolha quem faz."},
		"category_id": {func(in *UnplannedInput) { in.CategoryID = "cat-9" }, "Escolha a categoria."},
	}
	for field, c := range cases {
		_, err := e.svc.CreateUnplanned(ctx, "u1", unplannedIn(c.patch))
		var fe tasks.FieldErrors
		if !errors.As(err, &fe) || fe[field] != c.msg || len(fe) != 1 {
			t.Errorf("%s: err = %v", field, err)
		}
	}
	if len(e.store.occs) != 0 {
		t.Fatalf("gravou com erro: %+v", e.store.occs)
	}
}

func TestUnplannedPendingToday(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-a:pending" {
		t.Fatalf("today = %s", got)
	}
	items, err := e.svc.Today(ctx)
	e.must(err)
	if it := items[0]; !it.Unplanned || it.Title != "Lavar o tapete" || it.ExpectedDuration != 40 || it.Effort != tasks.EffortHeavy ||
		it.CategoryID != "cat-2" || !slices.Equal(it.Actions, []string{ActionComplete, ActionDelegate, ActionDelete}) {
		t.Fatalf("item = %+v", it)
	}
	if page, _, _ := e.svc.History(ctx, HistoryFilter{}, ""); len(page) != 0 {
		t.Fatalf("pendente no histórico: %+v", page)
	}
	if h := e.hours(); h != "a=0/0 b=0/0" {
		t.Fatalf("horas = %s", h)
	}
}

func TestUnplannedFutureThenOverdue(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", onDate("2026-12-19"))
	if got := e.today(); got != "" {
		t.Fatalf("16/12: %s", got)
	}
	if got := e.day("2026-12-19"); got != "unplanned:u1:19:a:complete,delegate,delete" {
		t.Fatalf("dia 19: %s", got)
	}
	if got := e.day("2026-12-18"); got != "" {
		t.Fatalf("dia 18: %s", got)
	}
	if items, _ := e.svc.Day(ctx, d("2026-12-19")); !items[0].Unplanned || items[0].CategoryID != "cat-2" {
		t.Fatalf("item do dia 19 = %+v", items[0])
	}
	e.setDay(19)
	if got := e.today(); got != "unplanned:u1:2026-12-19:user-a:pending" {
		t.Fatalf("no dia 19: %s", got)
	}
	e.setDay(20)
	if got := e.today(); got != "unplanned:u1:2026-12-19:user-a:pending:atrasada" {
		t.Fatalf("no dia 20: %s", got)
	}
}

// hours resume GET /hours de dezembro como "a=min/feitas b=min/feitas".
func (e *env) hours() string {
	e.t.Helper()
	h, err := e.svc.Hours(ctx, d("2026-12-01"), d("2026-12-31"), false)
	e.must(err)
	var out []string
	for _, tot := range h.Totals {
		out = append(out, short(tot.User)+"="+strconv.Itoa(tot.Minutes)+"/"+strconv.Itoa(tot.Count))
	}
	return strings.Join(out, " ")
}

func TestUnplannedComplete(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	occ, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	want := Occurrence{
		TaskID: u1, DueDate: "2026-12-16", Status: StatusDone, Assignee: "user-a", DoneBy: "user-b", Duration: 40, ExpectedDuration: 40,
		Effort: tasks.EffortHeavy, Title: "Lavar o tapete", ResolvedBy: "user-b", ResolvedDate: "2026-12-16",
		ResolvedAt: "2026-12-16T10:00:00-03:00", Kind: KindDone, Unplanned: true, CategoryID: "cat-2",
	}
	if occ != want {
		t.Fatalf("occ = %+v\nwant  %+v", occ, want)
	}
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != want {
		t.Fatalf("gravada = %+v", got)
	}
	// é de user-a e quem fez foi user-b: o front mostra nos dois painéis
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-a:done:por=user-b:40min" {
		t.Fatalf("today = %s", got)
	}
	if h := e.hours(); h != "a=0/0 b=40/1" {
		t.Fatalf("horas = %s", h)
	}
	page, _, err := e.svc.History(ctx, HistoryFilter{Unplanned: true}, "")
	e.must(err)
	if len(page) != 1 || page[0].Assignee != "user-a" || page[0].DoneBy != "user-b" || !page[0].TaskActive || !page[0].Unplanned {
		t.Fatalf("histórico = %+v", page)
	}

	// duração informada na conclusão
	e.unplanned("u2", nil)
	dur := 15
	occ, err = e.svc.Complete(ctx, "unplanned:u2", "2026-12-16", "user-a", &dur)
	e.must(err)
	if occ.Duration != 15 || occ.ExpectedDuration != 40 {
		t.Fatalf("com duração = %+v", occ)
	}
}

func TestUnplannedUndoGoesBackToPending(t *testing.T) {
	e := newEnv(t)
	created := e.unplanned("u1", nil)
	_, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	_, err = e.svc.AdjustDuration(ctx, u1, "2026-12-16", 55)
	e.must(err)
	if h := e.hours(); h != "a=0/0 b=55/1" {
		t.Fatalf("horas ajustadas = %s", h)
	}

	occ, err := e.svc.Undo(ctx, u1, "2026-12-16")
	e.must(err)
	if got, has, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); occ != created || !has || got != created {
		t.Fatalf("desfeita = %+v\ngravada = %+v\nquer %+v", occ, got, created)
	}
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-a:pending" {
		t.Fatalf("today = %s", got)
	}
	if h := e.hours(); h != "a=0/0 b=0/0" {
		t.Fatalf("horas = %s", h)
	}
	if page, _, _ := e.svc.History(ctx, HistoryFilter{}, ""); len(page) != 0 {
		t.Fatalf("histórico = %+v", page)
	}
}

// As de antes nasciam feitas, sem expected_duration e com a data já passada.
func TestUnplannedUndoOldRecord(t *testing.T) {
	e := newEnv(t)
	old := Occurrence{
		TaskID: "unplanned:old", DueDate: "2026-12-10", Status: StatusDone, Assignee: "user-b", DoneBy: "user-b", Duration: 30,
		Effort: tasks.EffortLight, Title: "Varrer a calçada", ResolvedBy: "user-a", ResolvedDate: "2026-12-10",
		ResolvedAt: "2026-12-10T15:07:00-03:00", Kind: KindDone, Unplanned: true, CategoryID: "cat-1",
	}
	e.must(e.store.PutUnplanned(ctx, old, nil))
	_, err := e.svc.Undo(ctx, "unplanned:old", "2026-12-10")
	e.must(err)
	if got := e.today(); got != "unplanned:old:2026-12-10:user-b:pending:atrasada" {
		t.Fatalf("today = %s", got)
	}
	if items, _ := e.svc.Today(ctx); items[0].ExpectedDuration != 30 {
		t.Fatalf("duração = %+v", items[0])
	}
}

func TestUnplannedAnticipated(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", onDate("2026-12-19"))
	occ, err := e.svc.Complete(ctx, u1, "2026-12-19", "user-a", nil)
	e.must(err)
	if occ.ResolvedDate != "2026-12-16" || occ.DueDate != "2026-12-19" {
		t.Fatalf("occ = %+v", occ)
	}
	if got := e.today(); got != "unplanned:u1:2026-12-19:user-a:done:por=user-a:40min" {
		t.Fatalf("today = %s", got)
	}
	if got := e.day("2026-12-19"); got != "" {
		t.Fatalf("dia 19 depois de feita: %s", got)
	}
	_, err = e.svc.Undo(ctx, u1, "2026-12-19")
	e.must(err)
	if got := e.day("2026-12-19"); got != "unplanned:u1:19:a:complete,delegate,delete" || e.today() != "" {
		t.Fatalf("dia 19 depois de desfazer: %s", got)
	}
}

func TestUnplannedDelegate(t *testing.T) {
	e := newEnv(t)
	created := e.unplanned("u1", nil)
	occ, err := e.svc.Delegate(ctx, u1, "2026-12-16", "user-a")
	e.must(err)
	if occ.Assignee != "user-b" || occ.Status != StatusPending {
		t.Fatalf("occ = %+v", occ)
	}
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-b:pending" {
		t.Fatalf("today = %s", got)
	}
	// passar de novo devolve
	occ, err = e.svc.Delegate(ctx, u1, "2026-12-16", "user-b")
	e.must(err)
	if occ != created {
		t.Fatalf("devolvida = %+v", occ)
	}
}

func TestUnplannedDelete(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	e.must(e.svc.DeleteUnplanned(ctx, u1, "2026-12-16", StatusPending))
	if got := e.today(); got != "" {
		t.Fatalf("pendente excluída: %s", got)
	}
	if err := e.svc.DeleteUnplanned(ctx, u1, "2026-12-16", StatusPending); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("excluir de novo: %v", err)
	}

	e.unplanned("u2", nil)
	_, err := e.svc.Complete(ctx, "unplanned:u2", "2026-12-16", "user-a", nil)
	e.must(err)
	e.must(e.svc.DeleteUnplanned(ctx, "unplanned:u2", "2026-12-16", StatusDone))
	if page, _, _ := e.svc.History(ctx, HistoryFilter{}, ""); len(page) != 0 || e.hours() != "a=0/0 b=0/0" || e.today() != "" {
		t.Fatalf("feita excluída: histórico %+v, horas %s, hoje %s", page, e.hours(), e.today())
	}
}

// Excluir numa tela velha não pode apagar o que a outra pessoa fez depois.
func TestUnplannedDeleteAfterItChanged(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	want, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	for _, seen := range []string{StatusPending, ""} {
		if err := e.svc.DeleteUnplanned(ctx, u1, "2026-12-16", seen); !errors.Is(err, tasks.ErrConflict) {
			t.Errorf("excluir a feita, vista como %q: %v", seen, err)
		}
	}
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != want {
		t.Fatalf("mudou a feita: %+v", got)
	}
	_, err = e.svc.Undo(ctx, u1, "2026-12-16")
	e.must(err)
	if err := e.svc.DeleteUnplanned(ctx, u1, "2026-12-16", StatusDone); !errors.Is(err, tasks.ErrConflict) {
		t.Fatalf("excluir a que voltou a pendente: %v", err)
	}
}

func TestDeleteUnplannedKeepsTaskOccurrences(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(nil), "2026-12-16")
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	if err := e.svc.DeleteUnplanned(ctx, "t1", "2026-12-16", StatusDone); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("err = %v", err)
	}
	if _, has, _ := e.store.GetOccurrence(ctx, "t1", "2026-12-16"); !has {
		t.Fatal("apagou a ocorrência da tarefa")
	}
}

func TestUnplannedWrongState(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	check := func(what string, err, want error) {
		t.Helper()
		if !errors.Is(err, want) {
			t.Errorf("%s: err = %v, quer %v", what, err, want)
		}
	}
	_, err := e.svc.Undo(ctx, u1, "2026-12-16")
	check("desfazer a pendente", err, ErrCannotUndo)
	_, err = e.svc.AdjustDuration(ctx, u1, "2026-12-16", 30)
	check("ajustar a pendente", err, tasks.ErrConflict)
	_, err = e.svc.Skip(ctx, u1, "2026-12-16", "user-a")
	check("pular", err, tasks.ErrNotFound)
	zero := 0
	_, err = e.svc.Complete(ctx, u1, "2026-12-16", "user-a", &zero)
	check("duração inválida", err, ErrInvalidDuration)

	_, err = e.svc.Complete(ctx, u1, "2026-12-16", "user-a", nil)
	e.must(err)
	_, err = e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	check("concluir a feita", err, ErrNotPending)
	_, err = e.svc.Delegate(ctx, u1, "2026-12-16", "user-a")
	check("passar a feita", err, ErrNotPending)

	for what, call := range map[string]func() error{
		"concluir": func() error { _, err := e.svc.Complete(ctx, "unplanned:x", "2026-12-16", "user-a", nil); return err },
		"passar":   func() error { _, err := e.svc.Delegate(ctx, "unplanned:x", "2026-12-16", "user-a"); return err },
		"desfazer": func() error { _, err := e.svc.Undo(ctx, "unplanned:x", "2026-12-16"); return err },
		"ajustar":  func() error { _, err := e.svc.AdjustDuration(ctx, "unplanned:x", "2026-12-16", 30); return err },
	} {
		check(what+" uma que não existe", call(), ErrOccurrenceNotFound)
	}
}

// raceStore roda race logo depois da primeira das duas leituras do Today.
type raceStore struct {
	*MemoryStore
	race func()
}

func (s *raceStore) once() {
	if s.race != nil {
		run := s.race
		s.race = nil
		run()
	}
}

func (s *raceStore) ListOpenUnplanned(ctx context.Context, from, to string) ([]Occurrence, error) {
	defer s.once()
	return s.MemoryStore.ListOpenUnplanned(ctx, from, to)
}

func (s *raceStore) ListResolvedOn(ctx context.Context, date string) ([]Occurrence, error) {
	defer s.once()
	return s.MemoryStore.ListResolvedOn(ctx, date)
}

func TestTodayKeepsTheOneCompletedDuringTheRead(t *testing.T) {
	e := newEnv(t)
	e.unplanned("u1", nil)
	other := *e.svc // conclui pelo store de verdade, no meio da leitura
	e.svc.Store = &raceStore{MemoryStore: e.store, race: func() {
		_, err := other.Complete(ctx, u1, "2026-12-16", "user-b", nil)
		e.must(err)
	}}
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-a:done:por=user-b:40min" {
		t.Fatalf("today = %s", got)
	}
}

// staleStore devolve leituras atrasadas: a da chave (duas ações ao mesmo
// tempo) e as do índice (que demora um pouco a atualizar).
type staleStore struct {
	*MemoryStore
	key        *Occurrence
	open       []Occurrence
	byCategory []Occurrence
}

func (s *staleStore) GetOccurrence(ctx context.Context, taskID, due string) (Occurrence, bool, error) {
	if s.key != nil {
		return *s.key, true, nil
	}
	return s.MemoryStore.GetOccurrence(ctx, taskID, due)
}

func (s *staleStore) ListOpenUnplanned(ctx context.Context, from, to string) ([]Occurrence, error) {
	if s.open != nil {
		return s.open, nil
	}
	return s.MemoryStore.ListOpenUnplanned(ctx, from, to)
}

func (s *staleStore) ListUnplannedByCategory(ctx context.Context, id string) ([]Occurrence, error) {
	if s.byCategory != nil {
		return s.byCategory, nil
	}
	return s.MemoryStore.ListUnplannedByCategory(ctx, id)
}

func TestUnplannedConcurrentActions(t *testing.T) {
	for what, second := range map[string]func(*Service) error{
		"concluir": func(s *Service) error { _, err := s.Complete(ctx, u1, "2026-12-16", "user-a", nil); return err },
		"passar":   func(s *Service) error { _, err := s.Delegate(ctx, u1, "2026-12-16", "user-a"); return err },
	} {
		e := newEnv(t)
		pending := e.unplanned("u1", nil)
		done, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
		e.must(err)
		// a segunda leu antes de a primeira gravar
		e.svc.Store = &staleStore{MemoryStore: e.store, key: &pending}
		if err := second(e.svc); !errors.Is(err, tasks.ErrConflict) {
			t.Errorf("%s ao mesmo tempo: %v", what, err)
		}
		if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != done {
			t.Errorf("%s ao mesmo tempo mudou a feita: %+v", what, got)
		}
	}
}

func TestTodayKeepsTheDoneWhenTheIndexIsLate(t *testing.T) {
	e := newEnv(t)
	pending := e.unplanned("u1", nil)
	_, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	e.svc.Store = &staleStore{MemoryStore: e.store, open: []Occurrence{pending}}
	if got := e.today(); got != "unplanned:u1:2026-12-16:user-a:done:por=user-b:40min" {
		t.Fatalf("today = %s", got)
	}
}

func TestCategoryInTodayAndHistory(t *testing.T) {
	e := newEnv(t)
	e.add("t1", daily(func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }), "2026-12-16")
	e.add("t2", daily(func(i *tasks.Input) { i.Title = "Varrer"; i.CategoryID = "cat-2" }), "2026-12-16")
	e.unplanned("u1", nil)

	items, err := e.svc.Today(ctx)
	e.must(err)
	got := map[string]string{}
	for _, it := range items {
		got[it.TaskID] = it.CategoryID
	}
	if got["t1"] != "cat-1" || got["t2"] != "cat-2" || got["unplanned:u1"] != "cat-2" {
		t.Fatalf("categorias no today = %v", got)
	}

	for _, id := range []string{"t1", "t2", u1} {
		_, err = e.svc.Complete(ctx, id, "2026-12-16", "user-a", nil)
		e.must(err)
	}
	// a categoria segue a tarefa (mover muda o histórico), inclusive excluída
	t2 := e.task("t2")
	t2.CategoryID = "cat-1"
	e.must(e.tasks.Update(ctx, t2, t2.Version))
	e.must(e.tasks.SoftDelete(ctx, "t2", "2026-12-16T11:00:00-03:00"))

	page, _, err := e.svc.History(ctx, HistoryFilter{}, "")
	e.must(err)
	got = map[string]string{}
	for _, it := range page {
		got[it.TaskID] = it.CategoryID
	}
	if got["t1"] != "cat-1" || got["t2"] != "cat-1" || got["unplanned:u1"] != "cat-2" {
		t.Fatalf("categorias no histórico = %v", got)
	}
}

func TestCategoryCountsAndMovesPendingUnplanned(t *testing.T) {
	e := newEnv(t)
	want := e.unplanned("u1", nil) // cat-2
	if n, err := e.svc.CategoryUsage(ctx, "cat-2"); err != nil || n != 1 {
		t.Fatalf("em uso = %d, %v", n, err)
	}
	if n, err := e.svc.MoveCategory(ctx, "cat-2", "cat-1"); err != nil || n != 1 {
		t.Fatalf("mover = %d, %v", n, err)
	}
	want.CategoryID = "cat-1"
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != want {
		t.Fatalf("movida = %+v", got)
	}
	if n, _ := e.svc.CategoryUsage(ctx, "cat-2"); n != 0 {
		t.Fatalf("sobrou %d", n)
	}
}

// A lista da categoria vem do índice, que demora um pouco a atualizar: mover
// não pode gravar a cópia velha nem deixar a imprevista para trás.
func TestMoveCategoryKeepsTheStateOfUnplanned(t *testing.T) {
	e := newEnv(t)
	pending := e.unplanned("u1", nil)
	want, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	gone := e.unplanned("u2", nil)
	e.must(e.svc.DeleteUnplanned(ctx, "unplanned:u2", "2026-12-16", StatusPending))
	moved := e.unplanned("u3", nil) // já foi para outra categoria
	kept := moved
	kept.CategoryID = "cat-3"
	e.must(e.store.PutUnplanned(ctx, kept, &moved))
	e.svc.Store = &staleStore{MemoryStore: e.store, byCategory: []Occurrence{pending, gone, moved}}
	// só conta o que mudou: o número aparece no aviso
	if n, err := e.svc.MoveCategory(ctx, "cat-2", "cat-1"); err != nil || n != 1 {
		t.Fatalf("mover = %d, %v", n, err)
	}
	if got, _, _ := e.store.GetOccurrence(ctx, "unplanned:u3", "2026-12-16"); got != kept {
		t.Fatalf("puxou a que já tinha mudado de categoria: %+v", got)
	}
	want.CategoryID = "cat-1"
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != want {
		t.Fatalf("movida = %+v\nquer %+v", got, want)
	}
	if _, has, _ := e.store.GetOccurrence(ctx, "unplanned:u2", "2026-12-16"); has {
		t.Fatal("a excluída voltou")
	}
}

// Se a imprevista muda entre a leitura e a gravação, mover segue com o resto e
// não a conta: repetir termina.
func TestMoveCategorySkipsTheOneThatChanged(t *testing.T) {
	e := newEnv(t)
	pending := e.unplanned("u1", nil)
	_, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	e.svc.Store = &staleStore{MemoryStore: e.store, key: &pending}
	if n, err := e.svc.MoveCategory(ctx, "cat-2", "cat-1"); err != nil || n != 0 {
		t.Fatalf("mover = %d, %v", n, err)
	}
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got.Status != StatusDone || got.CategoryID != "cat-2" {
		t.Fatalf("mudou a feita: %+v", got)
	}
}

// Mover a categoria e mexer na mesma imprevista ao mesmo tempo: quem leu antes
// não grava por cima.
func TestUnplannedChangesDuringMoveCategory(t *testing.T) {
	e := newEnv(t)
	pending := e.unplanned("u1", nil)
	moved := pending
	moved.CategoryID = "cat-1"
	e.must(e.store.PutUnplanned(ctx, moved, &pending))
	stale := *e.svc
	stale.Store = &staleStore{MemoryStore: e.store, key: &pending}
	if _, err := stale.Complete(ctx, u1, "2026-12-16", "user-b", nil); !errors.Is(err, tasks.ErrConflict) {
		t.Errorf("concluir com a categoria antiga: %v", err)
	}
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != moved {
		t.Fatalf("voltou para a categoria antiga: %+v", got)
	}

	before, err := e.svc.Complete(ctx, u1, "2026-12-16", "user-b", nil)
	e.must(err)
	want, err := e.svc.AdjustDuration(ctx, u1, "2026-12-16", 55)
	e.must(err)
	stale.Store = &staleStore{MemoryStore: e.store, key: &before}
	if n, err := stale.MoveCategory(ctx, "cat-1", "cat-2"); err != nil || n != 0 {
		t.Errorf("mover com o tempo antigo = %d, %v", n, err)
	}
	if got, _, _ := e.store.GetOccurrence(ctx, u1, "2026-12-16"); got != want {
		t.Fatalf("perdeu o ajuste do tempo: %+v", got)
	}
}

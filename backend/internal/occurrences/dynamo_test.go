package occurrences

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"sort"
	"sync"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

type fakeDB struct {
	queries []*dynamodb.QueryInput
	pages   []*dynamodb.QueryOutput
	get     *dynamodb.GetItemInput
	getItem map[string]types.AttributeValue
	tx      *dynamodb.TransactWriteItemsInput
	txErr   error
	// escritas avulsas (paralelas): put/del guardam a última, puts/dels
	// todas; itemErr falha todas; condFail recusa por due_date
	put      *dynamodb.PutItemInput
	del      *dynamodb.DeleteItemInput
	itemErr  error
	mu       sync.Mutex
	puts     []*dynamodb.PutItemInput
	dels     []*dynamodb.DeleteItemInput
	condFail map[string]bool

	// BatchGetItem: uma resposta por chamada, na ordem
	batches  []*dynamodb.BatchGetItemInput
	batchOut []*dynamodb.BatchGetItemOutput
}

func (f *fakeDB) BatchGetItem(_ context.Context, in *dynamodb.BatchGetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.BatchGetItemOutput, error) {
	f.batches = append(f.batches, in)
	if len(f.batchOut) == 0 {
		return &dynamodb.BatchGetItemOutput{}, nil
	}
	out := f.batchOut[0]
	f.batchOut = f.batchOut[1:]
	return out, nil
}

func (f *fakeDB) write(due string) error {
	if f.itemErr != nil {
		return f.itemErr
	}
	if f.condFail[due] {
		return &types.ConditionalCheckFailedException{}
	}
	return nil
}

func (f *fakeDB) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.put = in
	f.puts = append(f.puts, in)
	return &dynamodb.PutItemOutput{}, f.write(strVal(in.Item["due_date"]))
}

func (f *fakeDB) DeleteItem(_ context.Context, in *dynamodb.DeleteItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.del = in
	f.dels = append(f.dels, in)
	return &dynamodb.DeleteItemOutput{}, f.write(strVal(in.Key["due_date"]))
}

// sortedPuts devolve as gravações em ordem de due_date (chegam em paralelo).
func (f *fakeDB) sortedPuts() []*dynamodb.PutItemInput {
	sort.Slice(f.puts, func(i, j int) bool { return strVal(f.puts[i].Item["due_date"]) < strVal(f.puts[j].Item["due_date"]) })
	return f.puts
}

func (f *fakeDB) Query(_ context.Context, in *dynamodb.QueryInput, _ ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error) {
	cp := *in // o store reaproveita o input entre páginas
	f.queries = append(f.queries, &cp)
	p := f.pages[0]
	f.pages = f.pages[1:]
	return p, nil
}

func (f *fakeDB) GetItem(_ context.Context, in *dynamodb.GetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	f.get = in
	return &dynamodb.GetItemOutput{Item: f.getItem}, nil
}

func (f *fakeDB) TransactWriteItems(_ context.Context, in *dynamodb.TransactWriteItemsInput, _ ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error) {
	f.tx = in
	return &dynamodb.TransactWriteItemsOutput{}, f.txErr
}

func occItem(t *testing.T, o Occurrence) map[string]types.AttributeValue {
	t.Helper()
	m, err := attributevalue.MarshalMap(o)
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func strVal(av types.AttributeValue) string { return av.(*types.AttributeValueMemberS).Value }

func TestDynamoListOccurrences(t *testing.T) {
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "t1", DueDate: "2026-12-15", Status: StatusDone})},
			LastEvaluatedKey: map[string]types.AttributeValue{"task_id": &types.AttributeValueMemberS{Value: "t1"}}},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "t1", DueDate: "2026-12-16", Status: StatusDelegated})}},
	}}
	got, err := NewDynamoStore(db, "tasks-tb", "occ-tb").ListOccurrences(ctx, "t1", "2026-12-14")
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[1].Status != StatusDelegated {
		t.Fatalf("ocorrências = %+v", got)
	}
	q := db.queries[0]
	if *q.TableName != "occ-tb" || *q.KeyConditionExpression != "task_id = :t AND due_date > :a" || strVal(q.ExpressionAttributeValues[":a"]) != "2026-12-14" {
		t.Fatalf("query = %+v", q)
	}
	if db.queries[1].ExclusiveStartKey == nil {
		t.Fatal("não paginou")
	}
}

func TestDynamoListResolvedOnUsesIndex(t *testing.T) {
	db := &fakeDB{pages: []*dynamodb.QueryOutput{{}}}
	if _, err := NewDynamoStore(db, "tasks-tb", "occ-tb").ListResolvedOn(ctx, "2026-12-16"); err != nil {
		t.Fatal(err)
	}
	q := db.queries[0]
	if aws.ToString(q.IndexName) != "resolved_date-index" || *q.KeyConditionExpression != "resolved_date = :d" {
		t.Fatalf("query = %+v", q)
	}
}

func TestDynamoGetOccurrence(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if _, has, err := store.GetOccurrence(ctx, "t1", "2026-12-16"); has || err != nil {
		t.Fatalf("ausente: has=%v err=%v", has, err)
	}
	db.getItem = occItem(t, Occurrence{TaskID: "t1", DueDate: "2026-12-16", Status: StatusDone, Duration: 30,
		Prev: &Snapshot{TaskAssignee: "user-a"}})
	occ, has, err := store.GetOccurrence(ctx, "t1", "2026-12-16")
	if !has || err != nil || occ.Duration != 30 || occ.Prev == nil || occ.Prev.TaskAssignee != "user-a" {
		t.Fatalf("occ = %+v has=%v err=%v", occ, has, err)
	}
	if strVal(db.get.Key["task_id"]) != "t1" || strVal(db.get.Key["due_date"]) != "2026-12-16" {
		t.Fatalf("chave = %v", db.get.Key)
	}
}

func TestDynamoCommit(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	task := tasks.Task{ID: "t1", StartDate: "2026-12-16", Version: 3}
	occ := Occurrence{TaskID: "t1", DueDate: "2026-12-16", Status: StatusDone}
	if err := store.Commit(ctx, task, 2, Change{Occ: occ}); err != nil {
		t.Fatal(err)
	}
	items := db.tx.TransactItems
	if len(items) != 2 {
		t.Fatalf("transação com %d itens", len(items))
	}
	tp := items[0].Put
	if *tp.TableName != "tasks-tb" || *tp.ConditionExpression != tasks.VersionCondition {
		t.Fatalf("put da tarefa = %+v", tp)
	}
	if v := tp.ExpressionAttributeValues[":v"].(*types.AttributeValueMemberN).Value; v != "2" {
		t.Fatalf(":v = %s", v)
	}
	if op := items[1].Put; op == nil || *op.TableName != "occ-tb" || strVal(op.Item["status"]) != StatusDone {
		t.Fatalf("put da ocorrência = %+v", items[1])
	}

	if err := store.Commit(ctx, task, 2, Change{Occ: occ, Delete: true}); err != nil {
		t.Fatal(err)
	}
	del := db.tx.TransactItems[1].Delete
	if del == nil || strVal(del.Key["due_date"]) != "2026-12-16" {
		t.Fatalf("delete = %+v", db.tx.TransactItems[1])
	}

	db.txErr = &types.TransactionCanceledException{CancellationReasons: []types.CancellationReason{{Code: aws.String("ConditionalCheckFailed")}, {Code: aws.String("None")}}}
	if err := store.Commit(ctx, task, 2, Change{Occ: occ}); !errors.Is(err, tasks.ErrConflict) {
		t.Fatalf("err = %v, quer ErrConflict", err)
	}
}

func TestDynamoListHistory(t *testing.T) {
	lek := map[string]types.AttributeValue{"kind": s("done"), "resolved_at": s("2026-12-16T10:00:00-03:00"), "task_id": s("t1"), "due_date": s("2026-12-16")}
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		// filtro deixou só 1 dos lidos: continua até encher
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "t2", Kind: KindDone, DoneBy: "user-b"})}, LastEvaluatedKey: lek},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "t1", Kind: KindDone, DoneBy: "user-b"})}, LastEvaluatedKey: lek},
	}}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, next, err := store.ListHistory(ctx, HistoryFilter{By: "user-b"}, "", 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || next == "" {
		t.Fatalf("got %+v next %q", got, next)
	}
	q := db.queries[0]
	if aws.ToString(q.IndexName) != "history-index" || *q.KeyConditionExpression != "kind = :k" || aws.ToBool(q.ScanIndexForward) ||
		aws.ToString(q.FilterExpression) != "done_by = :p" || strVal(q.ExpressionAttributeValues[":p"]) != "user-b" || *q.Limit != 2 {
		t.Fatalf("query = %+v", q)
	}
	if *db.queries[1].Limit != 1 || db.queries[1].ExclusiveStartKey == nil {
		t.Fatalf("segunda query = %+v", db.queries[1])
	}

	// o cursor devolvido vira ExclusiveStartKey
	db.pages = []*dynamodb.QueryOutput{{}}
	if _, next, err := store.ListHistory(ctx, HistoryFilter{}, next, 2); err != nil || next != "" {
		t.Fatalf("fim: next=%q err=%v", next, err)
	}
	q = db.queries[2]
	if strVal(q.ExclusiveStartKey["task_id"]) != "t1" || strVal(q.ExclusiveStartKey["resolved_at"]) != "2026-12-16T10:00:00-03:00" || q.FilterExpression != nil {
		t.Fatalf("query com cursor = %+v", q)
	}

	if _, _, err := store.ListHistory(ctx, HistoryFilter{}, "eyJ4IjoieSJ9", 2); !errors.Is(err, ErrInvalidCursor) {
		t.Fatalf("cursor com chave errada: %v", err)
	}
}

// historyDB responde às consultas do histórico como o DynamoDB: continua depois
// da ExclusiveStartKey, lê até Limit itens e devolve a chave onde parou.
type historyDB struct {
	fakeDB
	t    *testing.T
	occs []Occurrence // na ordem do índice, da mais recente para a mais antiga
}

func (h *historyDB) Query(_ context.Context, in *dynamodb.QueryInput, _ ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error) {
	cp := *in
	h.queries = append(h.queries, &cp)
	from := 0
	if in.ExclusiveStartKey != nil {
		from = 1 + slices.IndexFunc(h.occs, func(o Occurrence) bool {
			return o.TaskID == strVal(in.ExclusiveStartKey["task_id"]) && o.DueDate == strVal(in.ExclusiveStartKey["due_date"]) &&
				o.ResolvedAt == strVal(in.ExclusiveStartKey["resolved_at"])
		})
	}
	to := min(from+int(*in.Limit), len(h.occs))
	out := &dynamodb.QueryOutput{}
	for _, o := range h.occs[from:to] {
		out.Items = append(out.Items, occItem(h.t, o))
	}
	if to-from == int(*in.Limit) { // parou no Limit: diz onde, mesmo no último item
		last := h.occs[to-1]
		out.LastEvaluatedKey = map[string]types.AttributeValue{
			"kind": s(KindDone), "resolved_at": s(last.ResolvedAt), "task_id": s(last.TaskID), "due_date": s(last.DueDate),
		}
	}
	return out, nil
}

// 40 feitas alternando duas categorias, em páginas de 5: o filtro devolve as 20
// de uma delas, em ordem, sem repetir nem pular.
func TestHistoryByCategoryPages(t *testing.T) {
	e := newEnv(t)
	e.svc.PageSize = 5
	e.add("t1", daily(nil), "2026-12-16")
	e.add("t2", daily(func(i *tasks.Input) { i.CategoryID = "cat-2" }), "2026-12-16")
	var done []Occurrence
	var want []string
	for i := range 40 {
		at := e.now.AddDate(0, 0, -i)
		o := Occurrence{TaskID: []string{"t1", "t2"}[i%2], DueDate: at.Format("2006-01-02"), Status: StatusDone, Kind: KindDone,
			DoneBy: "user-a", Duration: 20, ResolvedDate: at.Format("2006-01-02"), ResolvedAt: at.Format(time.RFC3339)}
		done = append(done, o)
		e.store.occs[occKey(o.TaskID, o.DueDate)] = o
		if o.TaskID == "t1" {
			want = append(want, o.DueDate)
		}
	}
	for name, store := range map[string]Store{"memória": e.store, "dynamo": NewDynamoStore(&historyDB{t: t, occs: done}, "tasks-tb", "occ-tb")} {
		e.svc.Store = store
		var got []string
		cursor := ""
		for page := 1; page == 1 || cursor != ""; page++ {
			items, next, err := e.svc.History(ctx, HistoryFilter{Categories: []string{"cat-1"}}, cursor)
			e.must(err)
			if page <= 4 && len(items) != 5 {
				t.Fatalf("%s, página %d: %d feitas", name, page, len(items))
			}
			for _, it := range items {
				got = append(got, it.DueDate)
			}
			cursor = next
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s:\n got %v\nwant %v", name, got, want)
		}
	}
}

// rareHistory são 250 feitas de uma tarefa comum, menos as das posições dadas,
// que são da rara; o filtro pega só a rara.
func rareHistory(t *testing.T, positions ...int) (*historyDB, HistoryFilter) {
	db := &historyDB{t: t}
	for i := range 250 {
		o := Occurrence{TaskID: "comum", DueDate: fmt.Sprintf("d%03d", i), ResolvedAt: fmt.Sprintf("r%03d", 999-i), Kind: KindDone, DoneBy: "user-a"}
		if slices.Contains(positions, i) {
			o.TaskID = "rara"
		}
		db.occs = append(db.occs, o)
	}
	return db, HistoryFilter{By: "user-a", Categories: []string{"rara"}, categoryOf: func(o Occurrence) string { return o.TaskID }}
}

// A página enche na última feita do bloco: o cursor é o do próprio bloco.
func TestDynamoListHistoryFillsAtBlockEnd(t *testing.T) {
	db, f := rareHistory(t, 0, historyBatch-1, 120)
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, next, err := store.ListHistory(ctx, f, "", 2)
	if err != nil || len(got) != 2 || got[1].DueDate != "d099" || next == "" || len(db.queries) != 1 {
		t.Fatalf("página 1: %+v next %q err %v, %d consultas", got, next, err, len(db.queries))
	}
	got, next, err = store.ListHistory(ctx, f, next, 2)
	if err != nil || len(got) != 1 || got[0].DueDate != "d120" || next != "" {
		t.Fatalf("página 2: %+v next %q err %v", got, next, err)
	}
}

// Categoria rara: lê blocos grandes até encher a página, em vez de uma consulta
// por punhado de feitas.
func TestDynamoListHistoryRareCategory(t *testing.T) {
	db, f := rareHistory(t, 0, 120, 249)
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, next, err := store.ListHistory(ctx, f, "", 2)
	if err != nil || len(got) != 2 || got[1].DueDate != "d120" || next == "" {
		t.Fatalf("página 1: %+v next %q err %v", got, next, err)
	}
	if len(db.queries) != 2 || aws.ToString(db.queries[1].FilterExpression) != "done_by = :p" {
		t.Fatalf("%d consultas: %+v", len(db.queries), db.queries)
	}
	got, next, err = store.ListHistory(ctx, f, next, 2)
	if err != nil || len(got) != 1 || got[0].DueDate != "d249" || next != "" {
		t.Fatalf("página 2: %+v next %q err %v", got, next, err)
	}
}

func TestDynamoCommitWritesKind(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if err := store.Commit(ctx, tasks.Task{ID: "t1"}, 0, Change{Occ: Occurrence{TaskID: "t1", DueDate: "d", Status: StatusDone, Kind: KindDone}}); err != nil {
		t.Fatal(err)
	}
	if strVal(db.tx.TransactItems[1].Put.Item["kind"]) != "done" {
		t.Fatal("kind não gravado")
	}
	if err := store.Commit(ctx, tasks.Task{ID: "t1"}, 0, Change{Occ: Occurrence{TaskID: "t1", DueDate: "d", Status: StatusSkipped}}); err != nil {
		t.Fatal(err)
	}
	if _, has := db.tx.TransactItems[1].Put.Item["kind"]; has {
		t.Fatal("pulada não pode ter kind (índice esparso)")
	}
}

func TestDynamoListHistoryUnplanned(t *testing.T) {
	db := &fakeDB{pages: []*dynamodb.QueryOutput{{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u1", Kind: KindDone, Unplanned: true})}}}}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, _, err := store.ListHistory(ctx, HistoryFilter{Unplanned: true}, "", 2)
	if err != nil || len(got) != 1 || !got[0].Unplanned {
		t.Fatalf("got %+v err %v", got, err)
	}
	q := db.queries[0]
	if aws.ToString(q.FilterExpression) != "unplanned = :u" || !q.ExpressionAttributeValues[":u"].(*types.AttributeValueMemberBOOL).Value {
		t.Fatalf("query = %+v", q)
	}
}

func TestDynamoCommitManyChanges(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	restored := Occurrence{TaskID: "c1", DueDate: "2026-12-16", Status: StatusPending}
	dropped := Occurrence{TaskID: "c1", DueDate: "2026-12-18", Status: StatusDelegated}
	if err := store.Commit(ctx, tasks.Task{ID: "c1"}, 0, Change{Occ: restored, Delete: true}, Change{Occ: dropped, Delete: true}); err != nil {
		t.Fatal(err)
	}
	items := db.tx.TransactItems
	if len(items) != 3 || items[1].Delete == nil || items[2].Delete == nil || strVal(items[2].Delete.Key["due_date"]) != "2026-12-18" {
		t.Fatalf("transação = %+v", items)
	}
}

func futureItems() []Occurrence {
	return []Occurrence{
		{TaskID: "m1", DueDate: "2026-12-20", Status: StatusPlanned, Assignee: "user-a", GeneratedAt: "2026-12-16T10:00:00-03:00"},
		{TaskID: "m1", DueDate: "2027-01-20", Status: StatusGhost, Assignee: "user-b"},
		{TaskID: "m1", DueDate: "2027-02-20", Status: StatusPlanned, Assignee: "user-a"},
	}
}

func TestDynamoPutFutureNeverOverwritesState(t *testing.T) {
	db := &fakeDB{condFail: map[string]bool{"2027-01-20": true}} // já tem registro com estado
	n, err := NewDynamoStore(db, "tasks-tb", "occ-tb").PutFuture(ctx, futureItems())
	if err != nil || n != 2 {
		t.Fatalf("n=%d err=%v", n, err)
	}
	puts := db.sortedPuts()
	if len(puts) != 3 {
		t.Fatalf("%d gravações", len(puts))
	}
	p := puts[0]
	if aws.ToString(p.TableName) != "occ-tb" || aws.ToString(p.ConditionExpression) != "attribute_not_exists(task_id) OR #s IN (:planned, :ghost)" ||
		p.ExpressionAttributeNames["#s"] != "status" || strVal(p.ExpressionAttributeValues[":planned"]) != StatusPlanned || strVal(p.ExpressionAttributeValues[":ghost"]) != StatusGhost {
		t.Fatalf("put = %+v", p)
	}
	if strVal(p.Item["status"]) != StatusPlanned || strVal(p.Item["assignee"]) != "user-a" || strVal(p.Item["generated_at"]) == "" {
		t.Fatalf("item = %v", p.Item)
	}
	for _, k := range []string{"kind", "resolved_date", "resolved_at"} {
		if _, has := p.Item[k]; has {
			t.Fatalf("futura não pode ter %s (índices)", k)
		}
	}
}

func TestDynamoDeleteWithStatus(t *testing.T) {
	db := &fakeDB{condFail: map[string]bool{"2027-01-20": true}} // virou feita nesse meio-tempo
	n, err := NewDynamoStore(db, "tasks-tb", "occ-tb").DeleteWithStatus(ctx, futureItems(), StatusPlanned, StatusGhost)
	if err != nil || n != 2 || len(db.dels) != 3 {
		t.Fatalf("n=%d err=%v dels=%d", n, err, len(db.dels))
	}
	del := db.dels[0]
	if aws.ToString(del.ConditionExpression) != "#s IN (:s0, :s1)" || del.ExpressionAttributeNames["#s"] != "status" ||
		strVal(del.ExpressionAttributeValues[":s0"]) != StatusPlanned || strVal(del.ExpressionAttributeValues[":s1"]) != StatusGhost ||
		strVal(del.Key["task_id"]) != "m1" || len(del.Key) != 2 {
		t.Fatalf("delete = %+v", del)
	}
}

func TestDynamoFutureWriteError(t *testing.T) {
	db := &fakeDB{itemErr: errors.New("throttled")}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if _, err := store.PutFuture(ctx, futureItems()); err == nil {
		t.Fatal("put: erro sumiu")
	}
	if _, err := store.DeleteWithStatus(ctx, futureItems(), StatusDelegated); err == nil {
		t.Fatal("delete: erro sumiu")
	}
}

func TestDynamoListBetween(t *testing.T) {
	db := &fakeDB{pages: []*dynamodb.QueryOutput{{}}}
	if _, err := NewDynamoStore(db, "tasks-tb", "occ-tb").ListBetween(ctx, "t1", "2026-12-17", "2026-12-20"); err != nil {
		t.Fatal(err)
	}
	q := db.queries[0]
	if *q.KeyConditionExpression != "task_id = :t AND due_date BETWEEN :f AND :u" || strVal(q.ExpressionAttributeValues[":f"]) != "2026-12-17" ||
		strVal(q.ExpressionAttributeValues[":u"]) != "2026-12-20" || strVal(q.ExpressionAttributeValues[":t"]) != "t1" {
		t.Fatalf("query = %+v", q)
	}
}

func TestDynamoPutUnplanned(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	pending := Occurrence{TaskID: "unplanned:u1", DueDate: "2026-12-16", Status: StatusPending, Assignee: "user-a", ExpectedDuration: 40,
		Kind: KindOpen, ResolvedAt: "2026-12-16", Unplanned: true}
	if err := store.PutUnplanned(ctx, pending, nil); err != nil {
		t.Fatal(err)
	}
	// o history-index exige kind e resolved_at; sem resolved_date, fica fora do outro índice
	it := db.put.Item
	if *db.put.TableName != "occ-tb" || *db.put.ConditionExpression != "attribute_not_exists(task_id)" ||
		!it["unplanned"].(*types.AttributeValueMemberBOOL).Value || strVal(it["kind"]) != "open" || strVal(it["resolved_at"]) != "2026-12-16" ||
		strVal(it["status"]) != "pending" || it["expected_duration"].(*types.AttributeValueMemberN).Value != "40" || it["resolved_date"] != nil {
		t.Fatalf("criação = %+v", db.put)
	}

	// mudança: só se o registro ainda está como foi lido
	done := pending
	done.Status, done.Kind, done.Assignee = StatusDone, KindDone, "user-b"
	if err := store.PutUnplanned(ctx, done, &pending); err != nil {
		t.Fatal(err)
	}
	p := db.put
	fields := map[string]string{"#f0": "status", "#f1": "assignee", "#f2": "duration", "#f3": "category_id"}
	if *p.ConditionExpression != "#f0 = :f0 AND #f1 = :f1 AND attribute_not_exists(#f2) AND attribute_not_exists(#f3)" ||
		!maps.Equal(p.ExpressionAttributeNames, fields) || len(p.ExpressionAttributeValues) != 2 ||
		strVal(p.ExpressionAttributeValues[":f0"]) != StatusPending || strVal(p.ExpressionAttributeValues[":f1"]) != "user-a" ||
		strVal(p.Item["status"]) != StatusDone {
		t.Fatalf("mudança = %+v", p)
	}
	done.Duration, done.CategoryID = 40, "cat-1"
	if err := store.PutUnplanned(ctx, pending, &done); err != nil {
		t.Fatal(err)
	}
	p = db.put
	if *p.ConditionExpression != "#f0 = :f0 AND #f1 = :f1 AND #f2 = :f2 AND #f3 = :f3" ||
		p.ExpressionAttributeValues[":f2"].(*types.AttributeValueMemberN).Value != "40" || strVal(p.ExpressionAttributeValues[":f3"]) != "cat-1" {
		t.Fatalf("mudança da feita = %+v", p)
	}
	db.itemErr = &types.ConditionalCheckFailedException{}
	if err := store.PutUnplanned(ctx, done, &pending); !errors.Is(err, tasks.ErrConflict) {
		t.Fatalf("mudou no meio: %v", err)
	}
	if err := store.PutUnplanned(ctx, pending, nil); !errors.Is(err, errUnplannedExists) {
		t.Fatalf("criar por cima: %v", err)
	}
}

func TestDynamoListOpenUnplanned(t *testing.T) {
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u1", Kind: KindOpen})}, LastEvaluatedKey: map[string]types.AttributeValue{"kind": s(KindOpen)}},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u2", Kind: KindOpen})}},
		{},
	}}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, err := store.ListOpenUnplanned(ctx, "", "2026-12-16")
	if err != nil || len(got) != 2 {
		t.Fatalf("got %+v err %v", got, err)
	}
	q := db.queries[0]
	if aws.ToString(q.IndexName) != HistoryIndex || *q.KeyConditionExpression != "kind = :k AND resolved_at <= :to" ||
		strVal(q.ExpressionAttributeValues[":k"]) != "open" || strVal(q.ExpressionAttributeValues[":to"]) != "2026-12-16" || len(q.ExpressionAttributeValues) != 2 {
		t.Fatalf("sem início = %+v", q)
	}
	if _, err := store.ListOpenUnplanned(ctx, "2026-12-17", "2026-12-31"); err != nil {
		t.Fatal(err)
	}
	q = db.queries[2]
	if *q.KeyConditionExpression != "kind = :k AND resolved_at BETWEEN :from AND :to" || strVal(q.ExpressionAttributeValues[":from"]) != "2026-12-17" ||
		strVal(q.ExpressionAttributeValues[":to"]) != "2026-12-31" {
		t.Fatalf("com início = %+v", q)
	}
}

func TestDynamoDeleteUnplanned(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if err := store.DeleteUnplanned(ctx, "unplanned:u1", "2026-12-16", StatusPending); err != nil {
		t.Fatal(err)
	}
	if *db.del.TableName != "occ-tb" || *db.del.ConditionExpression != "#s = :s" ||
		db.del.ExpressionAttributeNames["#s"] != "status" || strVal(db.del.ExpressionAttributeValues[":s"]) != "pending" ||
		strVal(db.del.Key["task_id"]) != "unplanned:u1" || strVal(db.del.Key["due_date"]) != "2026-12-16" {
		t.Fatalf("delete = %+v", db.del)
	}
	db.itemErr = &types.ConditionalCheckFailedException{}
	if err := store.DeleteUnplanned(ctx, "unplanned:u1", "2026-12-16", StatusPending); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("apagar sem registro: %v", err)
	}
	// o DynamoDB devolve o registro que barrou: existe, mas mudou
	if db.del.ReturnValuesOnConditionCheckFailure != types.ReturnValuesOnConditionCheckFailureAllOld {
		t.Fatalf("não pede o registro: %+v", db.del)
	}
	db.itemErr = &types.ConditionalCheckFailedException{Item: occItem(t, Occurrence{TaskID: "unplanned:u1", Status: StatusDone})}
	if err := store.DeleteUnplanned(ctx, "unplanned:u1", "2026-12-16", StatusPending); !errors.Is(err, tasks.ErrConflict) {
		t.Fatalf("apagar a que mudou: %v", err)
	}
}

func TestDynamoListUnplannedByCategory(t *testing.T) {
	more := map[string]types.AttributeValue{"kind": s(KindOpen)}
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u1", Unplanned: true, CategoryID: "cat-1"})}, LastEvaluatedKey: more},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u2", Unplanned: true, CategoryID: "cat-1"})}},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u3", Unplanned: true, CategoryID: "cat-1"})}},
	}}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, err := store.ListUnplannedByCategory(ctx, "cat-1")
	if err != nil || len(got) != 3 || got[2].TaskID != "unplanned:u3" {
		t.Fatalf("got %+v err %v", got, err)
	}
	// as pendentes antes das feitas: a concluída no meio da leitura não escapa
	if len(db.queries) != 3 || strVal(db.queries[0].ExpressionAttributeValues[":k"]) != "open" || strVal(db.queries[2].ExpressionAttributeValues[":k"]) != "done" ||
		db.queries[2].ExclusiveStartKey != nil {
		t.Fatalf("consultas = %+v", db.queries)
	}
	q := db.queries[0]
	if aws.ToString(q.IndexName) != HistoryIndex || aws.ToString(q.FilterExpression) != "unplanned = :u AND category_id = :c" ||
		strVal(q.ExpressionAttributeValues[":c"]) != "cat-1" || q.Limit != nil {
		t.Fatalf("query = %+v", q)
	}
	if db.queries[1].ExclusiveStartKey == nil {
		t.Fatal("não paginou")
	}
}

func TestDynamoOccurrencesOn(t *testing.T) {
	batchBackoff = 0
	ids := make([]string, 101) // passa de 100 chaves: duas chamadas
	for i := range ids {
		ids[i] = fmt.Sprintf("t%03d", i)
	}
	unprocessed := map[string]types.KeysAndAttributes{"occ-tb": {Keys: []map[string]types.AttributeValue{occKeyAV("t001", "2026-12-18")}}}
	db := &fakeDB{batchOut: []*dynamodb.BatchGetItemOutput{
		{Responses: map[string][]map[string]types.AttributeValue{"occ-tb": {occItem(t, Occurrence{TaskID: "t000", DueDate: "2026-12-18", Status: StatusPlanned})}}, UnprocessedKeys: unprocessed},
		{Responses: map[string][]map[string]types.AttributeValue{"occ-tb": {occItem(t, Occurrence{TaskID: "t001", DueDate: "2026-12-18", Status: StatusGhost})}}},
		{Responses: map[string][]map[string]types.AttributeValue{"occ-tb": {occItem(t, Occurrence{TaskID: "t100", DueDate: "2026-12-18", Status: StatusDelegated})}}},
	}}
	got, err := NewDynamoStore(db, "tasks-tb", "occ-tb").OccurrencesOn(ctx, "2026-12-18", ids)
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 3 || got[1].Status != StatusGhost || got[2].TaskID != "t100" {
		t.Fatalf("got = %+v", got)
	}
	if len(db.batches) != 3 || len(db.batches[0].RequestItems["occ-tb"].Keys) != 100 || len(db.batches[1].RequestItems["occ-tb"].Keys) != 1 ||
		strVal(db.batches[1].RequestItems["occ-tb"].Keys[0]["task_id"]) != "t001" || len(db.batches[2].RequestItems["occ-tb"].Keys) != 1 {
		t.Fatalf("chamadas = %+v", db.batches)
	}
	if k := db.batches[0].RequestItems["occ-tb"].Keys[5]; strVal(k["task_id"]) != "t005" || strVal(k["due_date"]) != "2026-12-18" {
		t.Fatalf("chave = %v", k)
	}
	if _, err := NewDynamoStore(&fakeDB{}, "tasks-tb", "occ-tb").OccurrencesOn(ctx, "2026-12-18", nil); err != nil {
		t.Fatalf("sem tarefas: %v", err)
	}
}

func TestDynamoOccurrencesOnGivesUp(t *testing.T) {
	batchBackoff = 0
	unprocessed := map[string]types.KeysAndAttributes{"occ-tb": {Keys: []map[string]types.AttributeValue{occKeyAV("t1", "2026-12-18")}}}
	db := &fakeDB{}
	for range 10 {
		db.batchOut = append(db.batchOut, &dynamodb.BatchGetItemOutput{UnprocessedKeys: unprocessed})
	}
	if _, err := NewDynamoStore(db, "tasks-tb", "occ-tb").OccurrencesOn(ctx, "2026-12-18", []string{"t1"}); err == nil {
		t.Fatal("deveria desistir")
	}
}

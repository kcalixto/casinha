package occurrences

import (
	"context"
	"errors"
	"testing"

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
	put     *dynamodb.PutItemInput
	del     *dynamodb.DeleteItemInput
	itemErr error // erro de PutItem/DeleteItem
}

func (f *fakeDB) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.put = in
	return &dynamodb.PutItemOutput{}, f.itemErr
}

func (f *fakeDB) DeleteItem(_ context.Context, in *dynamodb.DeleteItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error) {
	f.del = in
	return &dynamodb.DeleteItemOutput{}, f.itemErr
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
	if err := store.Commit(ctx, task, 2, occ, false); err != nil {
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

	if err := store.Commit(ctx, task, 2, occ, true); err != nil {
		t.Fatal(err)
	}
	del := db.tx.TransactItems[1].Delete
	if del == nil || strVal(del.Key["due_date"]) != "2026-12-16" {
		t.Fatalf("delete = %+v", db.tx.TransactItems[1])
	}

	db.txErr = &types.TransactionCanceledException{CancellationReasons: []types.CancellationReason{{Code: aws.String("ConditionalCheckFailed")}, {Code: aws.String("None")}}}
	if err := store.Commit(ctx, task, 2, occ, false); !errors.Is(err, tasks.ErrConflict) {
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

func TestDynamoCommitWritesKind(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if err := store.Commit(ctx, tasks.Task{ID: "t1"}, 0, Occurrence{TaskID: "t1", DueDate: "d", Status: StatusDone, Kind: KindDone}, false); err != nil {
		t.Fatal(err)
	}
	if strVal(db.tx.TransactItems[1].Put.Item["kind"]) != "done" {
		t.Fatal("kind não gravado")
	}
	if err := store.Commit(ctx, tasks.Task{ID: "t1"}, 0, Occurrence{TaskID: "t1", DueDate: "d", Status: StatusSkipped}, false); err != nil {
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

func TestDynamoPutUnplanned(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	occ := Occurrence{TaskID: "unplanned:u1", DueDate: "2026-12-16", Status: StatusDone, Kind: KindDone, Unplanned: true}
	if err := store.PutUnplanned(ctx, occ, false); err != nil {
		t.Fatal(err)
	}
	if *db.put.TableName != "occ-tb" || *db.put.ConditionExpression != "attribute_not_exists(task_id)" ||
		!db.put.Item["unplanned"].(*types.AttributeValueMemberBOOL).Value || strVal(db.put.Item["kind"]) != KindDone {
		t.Fatalf("put = %+v", db.put)
	}
	if err := store.PutUnplanned(ctx, occ, true); err != nil {
		t.Fatal(err)
	}
	if *db.put.ConditionExpression != "attribute_exists(task_id)" {
		t.Fatalf("condição do ajuste = %s", *db.put.ConditionExpression)
	}
	db.itemErr = &types.ConditionalCheckFailedException{}
	if err := store.PutUnplanned(ctx, occ, true); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("ajuste sem registro: %v", err)
	}
}

func TestDynamoDeleteUnplanned(t *testing.T) {
	db := &fakeDB{}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	if err := store.DeleteUnplanned(ctx, "unplanned:u1", "2026-12-16"); err != nil {
		t.Fatal(err)
	}
	if *db.del.TableName != "occ-tb" || *db.del.ConditionExpression != "attribute_exists(task_id)" ||
		strVal(db.del.Key["task_id"]) != "unplanned:u1" || strVal(db.del.Key["due_date"]) != "2026-12-16" {
		t.Fatalf("delete = %+v", db.del)
	}
	db.itemErr = &types.ConditionalCheckFailedException{}
	if err := store.DeleteUnplanned(ctx, "unplanned:u1", "2026-12-16"); !errors.Is(err, ErrOccurrenceNotFound) {
		t.Fatalf("apagar sem registro: %v", err)
	}
}

func TestDynamoListUnplannedByCategory(t *testing.T) {
	more := map[string]types.AttributeValue{"kind": s(KindDone)}
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u1", Unplanned: true, CategoryID: "cat-1"})}, LastEvaluatedKey: more},
		{Items: []map[string]types.AttributeValue{occItem(t, Occurrence{TaskID: "unplanned:u2", Unplanned: true, CategoryID: "cat-1"})}},
	}}
	store := NewDynamoStore(db, "tasks-tb", "occ-tb")
	got, err := store.ListUnplannedByCategory(ctx, "cat-1")
	if err != nil || len(got) != 2 || got[1].TaskID != "unplanned:u2" {
		t.Fatalf("got %+v err %v", got, err)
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

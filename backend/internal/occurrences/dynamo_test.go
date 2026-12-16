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
}

func (f *fakeDB) Query(_ context.Context, in *dynamodb.QueryInput, _ ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error) {
	f.queries = append(f.queries, in)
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

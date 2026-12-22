package tasks

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

type fakeDynamo struct {
	get    *dynamodb.GetItemInput
	put    *dynamodb.PutItemInput
	update *dynamodb.UpdateItemInput
	scans  []*dynamodb.ScanInput

	getItem  map[string]types.AttributeValue
	pages    []*dynamodb.ScanOutput
	writeErr error
}

func (f *fakeDynamo) GetItem(_ context.Context, in *dynamodb.GetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	f.get = in
	return &dynamodb.GetItemOutput{Item: f.getItem}, nil
}

func (f *fakeDynamo) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.put = in
	return &dynamodb.PutItemOutput{}, f.writeErr
}

func (f *fakeDynamo) UpdateItem(_ context.Context, in *dynamodb.UpdateItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.UpdateItemOutput, error) {
	f.update = in
	return &dynamodb.UpdateItemOutput{}, f.writeErr
}

func (f *fakeDynamo) Scan(_ context.Context, in *dynamodb.ScanInput, _ ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error) {
	f.scans = append(f.scans, in)
	page := f.pages[0]
	f.pages = f.pages[1:]
	return page, nil
}

func sampleTask(id string) Task {
	return Task{ID: id, Input: validInput(), StartDate: "2026-12-15", CreatedBy: "user-a",
		CreatedAt: "2026-12-15T10:00:00-03:00", UpdatedAt: "2026-12-15T10:00:00-03:00"}
}

func item(t *testing.T, task Task) map[string]types.AttributeValue {
	t.Helper()
	m, err := attributevalue.MarshalMap(task)
	if err != nil {
		t.Fatal(err)
	}
	return m
}

var conditionFailed = &types.ConditionalCheckFailedException{}

func TestDynamoList(t *testing.T) {
	db := &fakeDynamo{pages: []*dynamodb.ScanOutput{
		{Items: []map[string]types.AttributeValue{item(t, sampleTask("1"))},
			LastEvaluatedKey: map[string]types.AttributeValue{"id": &types.AttributeValueMemberS{Value: "1"}}},
		{Items: []map[string]types.AttributeValue{item(t, sampleTask("2"))}},
	}}
	got, err := NewDynamoRepository(db, "tb").List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].ID != "1" || got[1].ID != "2" {
		t.Fatalf("tasks = %+v", got)
	}
	if !slices.Equal(got[0].Weekdays, []int{4, 1}) {
		t.Fatalf("weekdays = %v", got[0].Weekdays)
	}
	if len(db.scans) != 2 || db.scans[1].ExclusiveStartKey == nil {
		t.Fatalf("não paginou: %d scans", len(db.scans))
	}
	if f := *db.scans[0].FilterExpression; !strings.Contains(f, "attribute_not_exists(deleted_at)") {
		t.Fatalf("filtro = %q", f)
	}
}

func TestDynamoGet(t *testing.T) {
	db := &fakeDynamo{getItem: item(t, sampleTask("x"))}
	got, err := NewDynamoRepository(db, "tb").Get(context.Background(), "x")
	if err != nil || got.ID != "x" || got.Title != "Lavar a louça" {
		t.Fatalf("Get = (%+v, %v)", got, err)
	}

	deleted := sampleTask("x")
	deleted.DeletedAt = "2026-12-16T09:00:00-03:00"
	for name, it := range map[string]map[string]types.AttributeValue{"ausente": nil, "excluída": item(t, deleted)} {
		db := &fakeDynamo{getItem: it}
		if _, err := NewDynamoRepository(db, "tb").Get(context.Background(), "x"); !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: err = %v, quer ErrNotFound", name, err)
		}
	}
}

func TestDynamoCreate(t *testing.T) {
	db := &fakeDynamo{}
	if err := NewDynamoRepository(db, "tb").Create(context.Background(), sampleTask("n")); err != nil {
		t.Fatal(err)
	}
	if *db.put.TableName != "tb" || *db.put.ConditionExpression != "attribute_not_exists(id)" {
		t.Fatalf("put = %+v", db.put)
	}
	if _, has := db.put.Item["deleted_at"]; has {
		t.Fatal("deleted_at vazio não deveria ser gravado")
	}
	for _, attr := range []string{"title", "expected_duration", "weekdays", "assignee", "start_date"} {
		if _, has := db.put.Item[attr]; !has {
			t.Errorf("atributo %s ausente no item (Input deve ficar achatado): %v", attr, db.put.Item)
		}
	}
	if _, has := db.put.Item["Input"]; has {
		t.Error("Input não pode virar mapa aninhado")
	}
}

func TestDynamoUpdate(t *testing.T) {
	db := &fakeDynamo{}
	repo := NewDynamoRepository(db, "tb")
	task := sampleTask("u")
	task.Version = 4
	if err := repo.Update(context.Background(), task, 3); err != nil {
		t.Fatal(err)
	}
	want := "attribute_exists(id) AND attribute_not_exists(deleted_at) AND (attribute_not_exists(version) OR version = :v)"
	if c := *db.put.ConditionExpression; c != want {
		t.Fatalf("condição = %q", c)
	}
	if v := db.put.ExpressionAttributeValues[":v"].(*types.AttributeValueMemberN).Value; v != "3" {
		t.Fatalf(":v = %s", v)
	}
	if v := db.put.Item["version"].(*types.AttributeValueMemberN).Value; v != "4" {
		t.Fatalf("version gravada = %s", v)
	}
	db.writeErr = conditionFailed
	if err := repo.Update(context.Background(), task, 3); !errors.Is(err, ErrConflict) {
		t.Fatalf("err = %v, quer ErrConflict", err)
	}
}

func TestDynamoSoftDelete(t *testing.T) {
	db := &fakeDynamo{}
	repo := NewDynamoRepository(db, "tb")
	at := "2026-12-16T09:00:00-03:00"
	if err := repo.SoftDelete(context.Background(), "d", at); err != nil {
		t.Fatal(err)
	}
	u := db.update
	if key := u.Key["id"].(*types.AttributeValueMemberS).Value; key != "d" {
		t.Fatalf("chave = %q", key)
	}
	if *u.UpdateExpression != "SET deleted_at = :at, updated_at = :at" {
		t.Fatalf("update = %q", *u.UpdateExpression)
	}
	if v := u.ExpressionAttributeValues[":at"].(*types.AttributeValueMemberS).Value; v != at {
		t.Fatalf(":at = %q", v)
	}
	if c := *u.ConditionExpression; c != "attribute_exists(id) AND attribute_not_exists(deleted_at)" {
		t.Fatalf("condição = %q", c)
	}
	db.writeErr = conditionFailed
	if err := repo.SoftDelete(context.Background(), "d", at); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, quer ErrNotFound", err)
	}
}

func TestMemoryRepository(t *testing.T) {
	ctx := context.Background()
	repo := NewMemoryRepository()
	if err := repo.Create(ctx, sampleTask("1")); err != nil {
		t.Fatal(err)
	}
	if err := repo.Create(ctx, sampleTask("1")); err == nil {
		t.Fatal("criar id repetido deveria falhar")
	}
	if err := repo.Update(ctx, sampleTask("nao-existe"), 0); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update inexistente: %v", err)
	}
	bumped := sampleTask("1")
	bumped.Version = 1
	if err := repo.Update(ctx, bumped, 0); err != nil {
		t.Fatalf("update na versão certa: %v", err)
	}
	if err := repo.Update(ctx, bumped, 0); !errors.Is(err, ErrConflict) {
		t.Fatalf("update em versão velha: %v", err)
	}
	if err := repo.SoftDelete(ctx, "1", "agora"); err != nil {
		t.Fatal(err)
	}
	if list, _ := repo.List(ctx); len(list) != 0 {
		t.Fatalf("excluída apareceu na lista: %+v", list)
	}
	if _, err := repo.Get(ctx, "1"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get excluída: %v", err)
	}
	if err := repo.Update(ctx, bumped, 1); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update excluída: %v", err)
	}
	if err := repo.SoftDelete(ctx, "1", "depois"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("excluir de novo: %v", err)
	}
	if raw := repo.Raw("1"); raw.DeletedAt != "agora" || raw.UpdatedAt != "agora" {
		t.Fatalf("item bruto = %+v", raw)
	}
}

func TestMemoryListAllIncludesDeleted(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryRepository(sampleTask("1"), sampleTask("2"))
	if err := m.SoftDelete(ctx, "2", "2026-12-16T10:00:00-03:00"); err != nil {
		t.Fatal(err)
	}
	all, err := m.ListAll(ctx)
	if err != nil || len(all) != 2 {
		t.Fatalf("all = %+v, %v", all, err)
	}
	if active, _ := m.List(ctx); len(active) != 1 {
		t.Fatalf("list = %+v", active)
	}
}

func TestDynamoListAllHasNoFilter(t *testing.T) {
	deleted := sampleTask("2")
	deleted.DeletedAt = "2026-12-16T10:00:00-03:00"
	db := &fakeDynamo{pages: []*dynamodb.ScanOutput{
		{Items: []map[string]types.AttributeValue{item(t, sampleTask("1"))},
			LastEvaluatedKey: map[string]types.AttributeValue{"id": &types.AttributeValueMemberS{Value: "1"}}},
		{Items: []map[string]types.AttributeValue{item(t, deleted)}},
	}}
	got, err := NewDynamoRepository(db, "tb").ListAll(context.Background())
	if err != nil || len(got) != 2 || got[1].DeletedAt == "" {
		t.Fatalf("all = %+v, %v", got, err)
	}
	if db.scans[0].FilterExpression != nil || db.scans[1].ExclusiveStartKey == nil {
		t.Fatalf("scans = %+v", db.scans)
	}
}

func TestMemorySetCategory(t *testing.T) {
	ctx := context.Background()
	task := sampleTask("1")
	task.CategoryID, task.Version = "cat-1", 3
	m := NewMemoryRepository(task)
	if err := m.SoftDelete(ctx, "1", "2026-12-16T10:00:00-03:00"); err != nil {
		t.Fatal(err)
	}
	if err := m.SetCategory(ctx, "1", "cat-1", "cat-2"); err != nil {
		t.Fatal(err)
	}
	if got := m.Raw("1"); got.CategoryID != "cat-2" || got.Version != 4 {
		t.Fatalf("got %+v", got)
	}
	if err := m.SetCategory(ctx, "1", "cat-1", "cat-2"); !errors.Is(err, ErrConflict) {
		t.Fatalf("categoria já mudou: %v", err)
	}
}

func TestDynamoSetCategory(t *testing.T) {
	db := &fakeDynamo{}
	r := NewDynamoRepository(db, "tb")
	if err := r.SetCategory(context.Background(), "1", "cat-1", "cat-2"); err != nil {
		t.Fatal(err)
	}
	u := db.update
	if *u.ConditionExpression != "category_id = :from" ||
		*u.UpdateExpression != "SET category_id = :to, version = if_not_exists(version, :zero) + :one" {
		t.Fatalf("update = %s / %s", *u.ConditionExpression, *u.UpdateExpression)
	}
	db.writeErr = conditionFailed
	if err := r.SetCategory(context.Background(), "1", "cat-1", "cat-2"); !errors.Is(err, ErrConflict) {
		t.Fatalf("condição: %v", err)
	}
}

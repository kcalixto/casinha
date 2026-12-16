package users

import (
	"context"
	"errors"
	"testing"

	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

type fakeDynamo struct {
	gotInput *dynamodb.GetItemInput
	item     map[string]types.AttributeValue
	err      error
	scan     *dynamodb.ScanInput
	items    []map[string]types.AttributeValue
}

func (f *fakeDynamo) Scan(_ context.Context, in *dynamodb.ScanInput, _ ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error) {
	f.scan = in
	return &dynamodb.ScanOutput{Items: f.items}, f.err
}

func (f *fakeDynamo) GetItem(_ context.Context, in *dynamodb.GetItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	f.gotInput = in
	if f.err != nil {
		return nil, f.err
	}
	return &dynamodb.GetItemOutput{Item: f.item}, nil
}

func s(v string) types.AttributeValue { return &types.AttributeValueMemberS{Value: v} }

func TestDynamoRepositoryGet(t *testing.T) {
	db := &fakeDynamo{item: map[string]types.AttributeValue{
		"id": s("user-a"), "name": s("UserA"), "color": s("#3B6FB6"), "color_bg": s("#E3ECF8"),
	}}
	repo := NewDynamoRepository(db, "casinha-tb-users-dev")

	u, err := repo.Get(context.Background(), "user-a")
	if err != nil {
		t.Fatal(err)
	}
	want := User{ID: "user-a", Name: "UserA", Color: "#3B6FB6", ColorBg: "#E3ECF8"}
	if u != want {
		t.Fatalf("user = %+v, quer %+v", u, want)
	}
	if *db.gotInput.TableName != "casinha-tb-users-dev" {
		t.Fatalf("tabela = %q", *db.gotInput.TableName)
	}
	if key, ok := db.gotInput.Key["id"].(*types.AttributeValueMemberS); !ok || key.Value != "user-a" {
		t.Fatalf("chave = %#v", db.gotInput.Key)
	}
}

func TestDynamoRepositoryGetNotFound(t *testing.T) {
	repo := NewDynamoRepository(&fakeDynamo{}, "t")
	if _, err := repo.Get(context.Background(), "user-a"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, quer ErrNotFound", err)
	}
}

func TestDynamoRepositoryGetError(t *testing.T) {
	boom := errors.New("boom")
	repo := NewDynamoRepository(&fakeDynamo{err: boom}, "t")
	if _, err := repo.Get(context.Background(), "user-a"); !errors.Is(err, boom) {
		t.Fatalf("err = %v, quer boom", err)
	}
}

func TestMemoryRepository(t *testing.T) {
	repo := NewMemoryRepository(User{ID: "user-b", Name: "UserB"})
	u, err := repo.Get(context.Background(), "user-b")
	if err != nil || u.Name != "UserB" {
		t.Fatalf("Get = (%+v, %v)", u, err)
	}
	if _, err := repo.Get(context.Background(), "user-a"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("err = %v, quer ErrNotFound", err)
	}
}

func TestDynamoRepositoryList(t *testing.T) {
	db := &fakeDynamo{items: []map[string]types.AttributeValue{
		{"id": s("user-b"), "name": s("UserB"), "color": s("#B4492A"), "color_bg": s("#FBE6DE")},
		{"id": s("user-a"), "name": s("UserA"), "color": s("#3B6FB6"), "color_bg": s("#E3ECF8")},
	}}
	got, err := NewDynamoRepository(db, "tb").List(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].ID != "user-a" || got[1].ID != "user-b" {
		t.Fatalf("users = %+v (quer ordenado por id)", got)
	}
	if *db.scan.TableName != "tb" {
		t.Fatalf("tabela = %q", *db.scan.TableName)
	}
}

func TestMemoryRepositoryList(t *testing.T) {
	repo := NewMemoryRepository(User{ID: "user-b"}, User{ID: "user-a"})
	got, _ := repo.List(context.Background())
	if len(got) != 2 || got[0].ID != "user-a" {
		t.Fatalf("users = %+v", got)
	}
}

package push

import (
	"context"
	"testing"

	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

type fakeDB struct {
	put   *dynamodb.PutItemInput
	del   *dynamodb.DeleteItemInput
	scans []*dynamodb.ScanInput
	pages []*dynamodb.ScanOutput
}

func (f *fakeDB) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.put = in
	return &dynamodb.PutItemOutput{}, nil
}

func (f *fakeDB) DeleteItem(_ context.Context, in *dynamodb.DeleteItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error) {
	f.del = in
	return &dynamodb.DeleteItemOutput{}, nil
}

func (f *fakeDB) Scan(_ context.Context, in *dynamodb.ScanInput, _ ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error) {
	cp := *in
	f.scans = append(f.scans, &cp)
	p := f.pages[0]
	f.pages = f.pages[1:]
	return p, nil
}

func str(av types.AttributeValue) string { return av.(*types.AttributeValueMemberS).Value }

func TestDynamoRepository(t *testing.T) {
	item, _ := attributevalue.MarshalMap(sub("https://e/2", "user-b"))
	db := &fakeDB{pages: []*dynamodb.ScanOutput{
		{Items: []map[string]types.AttributeValue{item}, LastEvaluatedKey: map[string]types.AttributeValue{"endpoint": &types.AttributeValueMemberS{Value: "https://e/2"}}},
		{Items: []map[string]types.AttributeValue{item}},
	}}
	repo := NewDynamoRepository(db, "push-tb")

	s := sub("https://e/1", "user-a")
	s.CreatedAt = "2026-12-16T10:00:00-03:00"
	if err := repo.Save(ctx, s); err != nil {
		t.Fatal(err)
	}
	if *db.put.TableName != "push-tb" || str(db.put.Item["endpoint"]) != "https://e/1" || str(db.put.Item["user"]) != "user-a" ||
		str(db.put.Item["p256dh"]) != "p-https://e/1" || str(db.put.Item["auth"]) != "a-https://e/1" || str(db.put.Item["created_at"]) == "" {
		t.Fatalf("put = %+v", db.put.Item)
	}

	if err := repo.Delete(ctx, "https://e/1"); err != nil {
		t.Fatal(err)
	}
	if *db.del.TableName != "push-tb" || str(db.del.Key["endpoint"]) != "https://e/1" || len(db.del.Key) != 1 {
		t.Fatalf("delete = %+v", db.del)
	}

	all, err := repo.List(ctx)
	if err != nil || len(all) != 2 || all[0].User != "user-b" {
		t.Fatalf("list = %+v err=%v", all, err)
	}
	if len(db.scans) != 2 || db.scans[1].ExclusiveStartKey == nil {
		t.Fatal("não paginou o Scan")
	}
}

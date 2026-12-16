// Package users lê a tabela de usuários (id = alias; name, color, color_bg).
// Nome e cor nunca ficam no código: vêm sempre daqui.
package users

import (
	"context"
	"errors"
	"fmt"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

type User struct {
	ID      string `json:"id" dynamodbav:"id"`
	Name    string `json:"name" dynamodbav:"name"`
	Color   string `json:"color" dynamodbav:"color"`
	ColorBg string `json:"color_bg" dynamodbav:"color_bg"`
}

var ErrNotFound = errors.New("usuário não encontrado")

type Repository interface {
	Get(ctx context.Context, id string) (User, error)
}

// DynamoGetter é o pedaço do cliente DynamoDB que o repositório usa.
type DynamoGetter interface {
	GetItem(ctx context.Context, in *dynamodb.GetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
}

type DynamoRepository struct {
	db    DynamoGetter
	table string
}

func NewDynamoRepository(db DynamoGetter, table string) *DynamoRepository {
	return &DynamoRepository{db: db, table: table}
}

func (r *DynamoRepository) Get(ctx context.Context, id string) (User, error) {
	out, err := r.db.GetItem(ctx, &dynamodb.GetItemInput{
		TableName: aws.String(r.table),
		Key:       map[string]types.AttributeValue{"id": &types.AttributeValueMemberS{Value: id}},
	})
	if err != nil {
		return User{}, fmt.Errorf("get user %s: %w", id, err)
	}
	if len(out.Item) == 0 {
		return User{}, ErrNotFound
	}
	var u User
	if err := attributevalue.UnmarshalMap(out.Item, &u); err != nil {
		return User{}, fmt.Errorf("unmarshal user %s: %w", id, err)
	}
	return u, nil
}

// MemoryRepository serve para testes.
type MemoryRepository map[string]User

func NewMemoryRepository(us ...User) MemoryRepository {
	m := MemoryRepository{}
	for _, u := range us {
		m[u.ID] = u
	}
	return m
}

func (m MemoryRepository) Get(_ context.Context, id string) (User, error) {
	u, ok := m[id]
	if !ok {
		return User{}, ErrNotFound
	}
	return u, nil
}

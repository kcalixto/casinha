// Package users lê a tabela de usuários (id = alias; name, color, color_bg).
// Nome e cor nunca ficam no código: vêm sempre daqui.
package users

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"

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
	// List devolve os usuários ordenados por id.
	List(ctx context.Context) ([]User, error)
}

// DynamoAPI é o pedaço do cliente DynamoDB que o repositório usa.
type DynamoAPI interface {
	GetItem(ctx context.Context, in *dynamodb.GetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	Scan(ctx context.Context, in *dynamodb.ScanInput, opts ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error)
}

type DynamoRepository struct {
	db    DynamoAPI
	table string
}

func NewDynamoRepository(db DynamoAPI, table string) *DynamoRepository {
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

// List lê a tabela inteira: são só dois registros, uma página basta.
func (r *DynamoRepository) List(ctx context.Context) ([]User, error) {
	out, err := r.db.Scan(ctx, &dynamodb.ScanInput{TableName: aws.String(r.table)})
	if err != nil {
		return nil, fmt.Errorf("scan users: %w", err)
	}
	var us []User
	if err := attributevalue.UnmarshalListOfMaps(out.Items, &us); err != nil {
		return nil, fmt.Errorf("unmarshal users: %w", err)
	}
	sortByID(us)
	return us, nil
}

func sortByID(us []User) {
	slices.SortFunc(us, func(a, b User) int { return strings.Compare(a.ID, b.ID) })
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

func (m MemoryRepository) List(context.Context) ([]User, error) {
	us := make([]User, 0, len(m))
	for _, u := range m {
		us = append(us, u)
	}
	sortByID(us)
	return us, nil
}

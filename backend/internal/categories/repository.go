package categories

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

var ErrNotFound = errors.New("categoria não encontrada")

type Repository interface {
	// List devolve todas, ordenadas pelo nome (sem caixa nem acento).
	List(ctx context.Context) ([]Category, error)
	Get(ctx context.Context, id string) (Category, error)
	Create(ctx context.Context, c Category) error
	// Update troca o item inteiro; ErrNotFound se não existe.
	Update(ctx context.Context, c Category) error
	// Delete apaga de vez; ErrNotFound se não existe.
	Delete(ctx context.Context, id string) error
}

// DynamoAPI é o pedaço do cliente DynamoDB que o repositório usa.
type DynamoAPI interface {
	GetItem(ctx context.Context, in *dynamodb.GetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	PutItem(ctx context.Context, in *dynamodb.PutItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error)
	DeleteItem(ctx context.Context, in *dynamodb.DeleteItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error)
	Scan(ctx context.Context, in *dynamodb.ScanInput, opts ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error)
}

type DynamoRepository struct {
	db    DynamoAPI
	table string
}

func NewDynamoRepository(db DynamoAPI, table string) *DynamoRepository {
	return &DynamoRepository{db: db, table: table}
}

func sortByName(cs []Category) {
	slices.SortFunc(cs, func(a, b Category) int {
		if c := strings.Compare(Fold(a.Name), Fold(b.Name)); c != 0 {
			return c
		}
		return strings.Compare(a.ID, b.ID)
	})
}

func (r *DynamoRepository) List(ctx context.Context) ([]Category, error) {
	var out []Category
	var start map[string]types.AttributeValue
	for {
		page, err := r.db.Scan(ctx, &dynamodb.ScanInput{TableName: aws.String(r.table), ExclusiveStartKey: start})
		if err != nil {
			return nil, fmt.Errorf("scan categories: %w", err)
		}
		var cs []Category
		if err := attributevalue.UnmarshalListOfMaps(page.Items, &cs); err != nil {
			return nil, fmt.Errorf("unmarshal categories: %w", err)
		}
		out = append(out, cs...)
		if len(page.LastEvaluatedKey) == 0 {
			sortByName(out)
			return out, nil
		}
		start = page.LastEvaluatedKey
	}
}

func (r *DynamoRepository) Get(ctx context.Context, id string) (Category, error) {
	res, err := r.db.GetItem(ctx, &dynamodb.GetItemInput{TableName: aws.String(r.table), Key: key(id)})
	if err != nil {
		return Category{}, fmt.Errorf("get category %s: %w", id, err)
	}
	if len(res.Item) == 0 {
		return Category{}, ErrNotFound
	}
	var c Category
	if err := attributevalue.UnmarshalMap(res.Item, &c); err != nil {
		return Category{}, fmt.Errorf("unmarshal category %s: %w", id, err)
	}
	return c, nil
}

func (r *DynamoRepository) Create(ctx context.Context, c Category) error {
	return r.put(ctx, c, "attribute_not_exists(id)")
}

func (r *DynamoRepository) Update(ctx context.Context, c Category) error {
	return r.put(ctx, c, "attribute_exists(id)")
}

func (r *DynamoRepository) put(ctx context.Context, c Category, cond string) error {
	it, err := attributevalue.MarshalMap(c)
	if err != nil {
		return fmt.Errorf("marshal category %s: %w", c.ID, err)
	}
	_, err = r.db.PutItem(ctx, &dynamodb.PutItemInput{
		TableName: aws.String(r.table), Item: it, ConditionExpression: aws.String(cond),
	})
	return mapErr(err, c.ID)
}

func (r *DynamoRepository) Delete(ctx context.Context, id string) error {
	_, err := r.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{
		TableName: aws.String(r.table), Key: key(id), ConditionExpression: aws.String("attribute_exists(id)"),
	})
	return mapErr(err, id)
}

func mapErr(err error, id string) error {
	if err == nil {
		return nil
	}
	var ccf *types.ConditionalCheckFailedException
	if errors.As(err, &ccf) {
		return ErrNotFound
	}
	return fmt.Errorf("write category %s: %w", id, err)
}

func key(id string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"id": &types.AttributeValueMemberS{Value: id}}
}

// MemoryRepository é o fake dos testes.
type MemoryRepository struct {
	mu    sync.Mutex
	items map[string]Category
}

func NewMemoryRepository(cs ...Category) *MemoryRepository {
	m := &MemoryRepository{items: map[string]Category{}}
	for _, c := range cs {
		m.items[c.ID] = c
	}
	return m
}

func (m *MemoryRepository) List(context.Context) ([]Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Category, 0, len(m.items))
	for _, c := range m.items {
		out = append(out, c)
	}
	sortByName(out)
	return out, nil
}

func (m *MemoryRepository) Get(_ context.Context, id string) (Category, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.items[id]
	if !ok {
		return Category{}, ErrNotFound
	}
	return c, nil
}

func (m *MemoryRepository) Create(_ context.Context, c Category) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.items[c.ID]; ok {
		return fmt.Errorf("category %s já existe", c.ID)
	}
	m.items[c.ID] = c
	return nil
}

func (m *MemoryRepository) Update(_ context.Context, c Category) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.items[c.ID]; !ok {
		return ErrNotFound
	}
	m.items[c.ID] = c
	return nil
}

func (m *MemoryRepository) Delete(_ context.Context, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.items[id]; !ok {
		return ErrNotFound
	}
	delete(m.items, id)
	return nil
}

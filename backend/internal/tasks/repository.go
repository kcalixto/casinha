package tasks

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"sync"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

// ErrNotFound vale para tarefa inexistente e para tarefa excluída.
var ErrNotFound = errors.New("tarefa não encontrada")

// ErrConflict: a tarefa mudou desde a leitura (versão diferente).
var ErrConflict = errors.New("a tarefa mudou enquanto você editava")

// Repository nunca devolve tarefa excluída (deleted_at preenchido).
type Repository interface {
	List(ctx context.Context) ([]Task, error)
	// ListAll inclui as excluídas (histórico, horas e categorias).
	ListAll(ctx context.Context) ([]Task, error)
	Get(ctx context.Context, id string) (Task, error)
	Create(ctx context.Context, t Task) error
	// Update troca o item inteiro se a versão guardada ainda é prevVersion.
	// ErrConflict quando a condição falha.
	Update(ctx context.Context, t Task, prevVersion int) error
	// SoftDelete grava deleted_at e updated_at = at.
	// SetCategory troca from por to e soma version, inclusive em tarefa
	// excluída (mover categoria). ErrConflict se a categoria não é mais from.
	SetCategory(ctx context.Context, id, from, to string) error
	SoftDelete(ctx context.Context, id, at string) error
}

// DynamoAPI é o pedaço do cliente DynamoDB que o repositório usa.
type DynamoAPI interface {
	GetItem(ctx context.Context, in *dynamodb.GetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	PutItem(ctx context.Context, in *dynamodb.PutItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error)
	UpdateItem(ctx context.Context, in *dynamodb.UpdateItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.UpdateItemOutput, error)
	Scan(ctx context.Context, in *dynamodb.ScanInput, opts ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error)
}

const activeCondition = "attribute_exists(id) AND attribute_not_exists(deleted_at)"

// VersionCondition confere a trava otimista; item antigo sem version conta como 0.
const VersionCondition = activeCondition + " AND (attribute_not_exists(version) OR version = :v)"

type DynamoRepository struct {
	db    DynamoAPI
	table string
}

func NewDynamoRepository(db DynamoAPI, table string) *DynamoRepository {
	return &DynamoRepository{db: db, table: table}
}

func (r *DynamoRepository) List(ctx context.Context) ([]Task, error) {
	return r.scan(ctx, aws.String("attribute_not_exists(deleted_at)"))
}

func (r *DynamoRepository) ListAll(ctx context.Context) ([]Task, error) {
	return r.scan(ctx, nil)
}

func (r *DynamoRepository) scan(ctx context.Context, filter *string) ([]Task, error) {
	var out []Task
	var start map[string]types.AttributeValue
	for {
		page, err := r.db.Scan(ctx, &dynamodb.ScanInput{
			TableName:         aws.String(r.table),
			FilterExpression:  filter,
			ExclusiveStartKey: start,
		})
		if err != nil {
			return nil, fmt.Errorf("scan tasks: %w", err)
		}
		var ts []Task
		if err := attributevalue.UnmarshalListOfMaps(page.Items, &ts); err != nil {
			return nil, fmt.Errorf("unmarshal tasks: %w", err)
		}
		out = append(out, ts...)
		if len(page.LastEvaluatedKey) == 0 {
			return out, nil
		}
		start = page.LastEvaluatedKey
	}
}

func (r *DynamoRepository) Get(ctx context.Context, id string) (Task, error) {
	res, err := r.db.GetItem(ctx, &dynamodb.GetItemInput{TableName: aws.String(r.table), Key: key(id)})
	if err != nil {
		return Task{}, fmt.Errorf("get task %s: %w", id, err)
	}
	if len(res.Item) == 0 {
		return Task{}, ErrNotFound
	}
	var t Task
	if err := attributevalue.UnmarshalMap(res.Item, &t); err != nil {
		return Task{}, fmt.Errorf("unmarshal task %s: %w", id, err)
	}
	if t.DeletedAt != "" {
		return Task{}, ErrNotFound
	}
	return t, nil
}

func (r *DynamoRepository) Create(ctx context.Context, t Task) error {
	it, err := attributevalue.MarshalMap(t)
	if err != nil {
		return fmt.Errorf("marshal task %s: %w", t.ID, err)
	}
	_, err = r.db.PutItem(ctx, &dynamodb.PutItemInput{
		TableName:           aws.String(r.table),
		Item:                it,
		ConditionExpression: aws.String("attribute_not_exists(id)"),
	})
	return mapConditionErr(err, t.ID, ErrNotFound)
}

func (r *DynamoRepository) Update(ctx context.Context, t Task, prevVersion int) error {
	it, err := attributevalue.MarshalMap(t)
	if err != nil {
		return fmt.Errorf("marshal task %s: %w", t.ID, err)
	}
	_, err = r.db.PutItem(ctx, &dynamodb.PutItemInput{
		TableName:                 aws.String(r.table),
		Item:                      it,
		ConditionExpression:       aws.String(VersionCondition),
		ExpressionAttributeValues: map[string]types.AttributeValue{":v": VersionValue(prevVersion)},
	})
	return mapConditionErr(err, t.ID, ErrConflict)
}

// VersionValue formata a versão para condições do DynamoDB.
func VersionValue(v int) types.AttributeValue {
	return &types.AttributeValueMemberN{Value: strconv.Itoa(v)}
}

func (r *DynamoRepository) SoftDelete(ctx context.Context, id, at string) error {
	_, err := r.db.UpdateItem(ctx, &dynamodb.UpdateItemInput{
		TableName:                 aws.String(r.table),
		Key:                       key(id),
		UpdateExpression:          aws.String("SET deleted_at = :at, updated_at = :at"),
		ConditionExpression:       aws.String(activeCondition),
		ExpressionAttributeValues: map[string]types.AttributeValue{":at": &types.AttributeValueMemberS{Value: at}},
	})
	return mapConditionErr(err, id, ErrNotFound)
}

func (r *DynamoRepository) SetCategory(ctx context.Context, id, from, to string) error {
	_, err := r.db.UpdateItem(ctx, &dynamodb.UpdateItemInput{
		TableName:           aws.String(r.table),
		Key:                 key(id),
		UpdateExpression:    aws.String("SET category_id = :to, version = if_not_exists(version, :zero) + :one"),
		ConditionExpression: aws.String("category_id = :from"),
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":to": &types.AttributeValueMemberS{Value: to}, ":from": &types.AttributeValueMemberS{Value: from},
			":zero": VersionValue(0), ":one": VersionValue(1),
		},
	})
	return mapConditionErr(err, id, ErrConflict)
}

func mapConditionErr(err error, id string, onCondition error) error {
	if err == nil {
		return nil
	}
	var ccf *types.ConditionalCheckFailedException
	if errors.As(err, &ccf) {
		return onCondition
	}
	return fmt.Errorf("write task %s: %w", id, err)
}

func key(id string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"id": &types.AttributeValueMemberS{Value: id}}
}

// MemoryRepository é o fake dos testes, com a mesma semântica do DynamoDB.
type MemoryRepository struct {
	mu    sync.Mutex
	items map[string]Task
}

func NewMemoryRepository(ts ...Task) *MemoryRepository {
	m := &MemoryRepository{items: map[string]Task{}}
	for _, t := range ts {
		m.items[t.ID] = t
	}
	return m
}

func (m *MemoryRepository) List(context.Context) ([]Task, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var out []Task
	for _, t := range m.items {
		if t.DeletedAt == "" {
			out = append(out, t)
		}
	}
	return out, nil
}

func (m *MemoryRepository) ListAll(context.Context) ([]Task, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Task, 0, len(m.items))
	for _, t := range m.items {
		out = append(out, t)
	}
	return out, nil
}

func (m *MemoryRepository) Get(_ context.Context, id string) (Task, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.items[id]
	if !ok || t.DeletedAt != "" {
		return Task{}, ErrNotFound
	}
	return t, nil
}

func (m *MemoryRepository) Create(_ context.Context, t Task) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.items[t.ID]; ok {
		return fmt.Errorf("task %s já existe", t.ID)
	}
	m.items[t.ID] = t
	return nil
}

func (m *MemoryRepository) Update(_ context.Context, t Task, prevVersion int) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	cur, ok := m.items[t.ID]
	if !ok || cur.DeletedAt != "" {
		return ErrNotFound
	}
	if cur.Version != prevVersion {
		return ErrConflict
	}
	m.items[t.ID] = t
	return nil
}

func (m *MemoryRepository) SoftDelete(_ context.Context, id, at string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.items[id]
	if !ok || t.DeletedAt != "" {
		return ErrNotFound
	}
	t.DeletedAt, t.UpdatedAt = at, at
	m.items[id] = t
	return nil
}

func (m *MemoryRepository) SetCategory(_ context.Context, id, from, to string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	t, ok := m.items[id]
	if !ok || t.CategoryID != from {
		return ErrConflict
	}
	t.CategoryID = to
	t.Version++
	m.items[id] = t
	return nil
}

// Raw devolve o item como está guardado, inclusive excluído (para testes).
func (m *MemoryRepository) Raw(id string) Task {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.items[id]
}

package push

import (
	"context"
	"fmt"
	"sync"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

// MemoryRepository é o fake dos testes.
type MemoryRepository struct {
	mu   sync.Mutex
	subs map[string]Subscription
}

func NewMemoryRepository() *MemoryRepository {
	return &MemoryRepository{subs: map[string]Subscription{}}
}

func (m *MemoryRepository) Save(_ context.Context, s Subscription) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.subs[s.Endpoint] = s
	return nil
}

func (m *MemoryRepository) Delete(_ context.Context, endpoint string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.subs, endpoint)
	return nil
}

func (m *MemoryRepository) List(_ context.Context) ([]Subscription, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	out := make([]Subscription, 0, len(m.subs))
	for _, s := range m.subs {
		out = append(out, s)
	}
	return out, nil
}

// DynamoAPI é o pedaço do cliente DynamoDB que o repositório usa.
type DynamoAPI interface {
	PutItem(ctx context.Context, in *dynamodb.PutItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error)
	DeleteItem(ctx context.Context, in *dynamodb.DeleteItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error)
	Scan(ctx context.Context, in *dynamodb.ScanInput, opts ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error)
}

// DynamoRepository usa a tabela casinha-tb-push-{stage} (hash endpoint).
type DynamoRepository struct {
	db    DynamoAPI
	table string
}

func NewDynamoRepository(db DynamoAPI, table string) *DynamoRepository {
	return &DynamoRepository{db: db, table: table}
}

func (d *DynamoRepository) Save(ctx context.Context, s Subscription) error {
	item, err := attributevalue.MarshalMap(s)
	if err != nil {
		return fmt.Errorf("marshal inscrição: %w", err)
	}
	if _, err := d.db.PutItem(ctx, &dynamodb.PutItemInput{TableName: aws.String(d.table), Item: item}); err != nil {
		return fmt.Errorf("gravar inscrição: %w", err)
	}
	return nil
}

func (d *DynamoRepository) Delete(ctx context.Context, endpoint string) error {
	_, err := d.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{
		TableName: aws.String(d.table),
		Key:       map[string]types.AttributeValue{"endpoint": &types.AttributeValueMemberS{Value: endpoint}},
	})
	if err != nil {
		return fmt.Errorf("apagar inscrição: %w", err)
	}
	return nil
}

func (d *DynamoRepository) List(ctx context.Context) ([]Subscription, error) {
	in := &dynamodb.ScanInput{TableName: aws.String(d.table)}
	var out []Subscription
	for {
		res, err := d.db.Scan(ctx, in)
		if err != nil {
			return nil, fmt.Errorf("listar inscrições: %w", err)
		}
		var page []Subscription
		if err := attributevalue.UnmarshalListOfMaps(res.Items, &page); err != nil {
			return nil, fmt.Errorf("unmarshal inscrições: %w", err)
		}
		out = append(out, page...)
		if len(res.LastEvaluatedKey) == 0 {
			return out, nil
		}
		in.ExclusiveStartKey = res.LastEvaluatedKey
	}
}

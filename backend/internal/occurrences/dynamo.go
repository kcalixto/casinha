package occurrences

import (
	"context"
	"errors"
	"fmt"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// ResolvedDateIndex é o GSI (hash resolved_date) das ocorrências.
const ResolvedDateIndex = "resolved_date-index"

// DynamoAPI é o pedaço do cliente DynamoDB usado aqui.
type DynamoAPI interface {
	Query(ctx context.Context, in *dynamodb.QueryInput, opts ...func(*dynamodb.Options)) (*dynamodb.QueryOutput, error)
	GetItem(ctx context.Context, in *dynamodb.GetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error)
	TransactWriteItems(ctx context.Context, in *dynamodb.TransactWriteItemsInput, opts ...func(*dynamodb.Options)) (*dynamodb.TransactWriteItemsOutput, error)
	PutItem(ctx context.Context, in *dynamodb.PutItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error)
	DeleteItem(ctx context.Context, in *dynamodb.DeleteItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error)
}

type DynamoStore struct {
	db         DynamoAPI
	tasksTable string
	occTable   string
}

func NewDynamoStore(db DynamoAPI, tasksTable, occTable string) *DynamoStore {
	return &DynamoStore{db: db, tasksTable: tasksTable, occTable: occTable}
}

func s(v string) types.AttributeValue { return &types.AttributeValueMemberS{Value: v} }

func (d *DynamoStore) query(ctx context.Context, in *dynamodb.QueryInput) ([]Occurrence, error) {
	var out []Occurrence
	for {
		res, err := d.db.Query(ctx, in)
		if err != nil {
			return nil, fmt.Errorf("query occurrences: %w", err)
		}
		var page []Occurrence
		if err := attributevalue.UnmarshalListOfMaps(res.Items, &page); err != nil {
			return nil, fmt.Errorf("unmarshal occurrences: %w", err)
		}
		out = append(out, page...)
		if len(res.LastEvaluatedKey) == 0 {
			return out, nil
		}
		in.ExclusiveStartKey = res.LastEvaluatedKey
	}
}

func (d *DynamoStore) ListOccurrences(ctx context.Context, taskID, after string) ([]Occurrence, error) {
	return d.query(ctx, &dynamodb.QueryInput{
		TableName:                 aws.String(d.occTable),
		KeyConditionExpression:    aws.String("task_id = :t AND due_date > :a"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":t": s(taskID), ":a": s(after)},
	})
}

func (d *DynamoStore) ListResolvedOn(ctx context.Context, date string) ([]Occurrence, error) {
	return d.query(ctx, &dynamodb.QueryInput{
		TableName:                 aws.String(d.occTable),
		IndexName:                 aws.String(ResolvedDateIndex),
		KeyConditionExpression:    aws.String("resolved_date = :d"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":d": s(date)},
	})
}

// ListDoneBetween lê o history-index. resolved_at é RFC3339 no fuso de SP,
// então começa pela data civil: BETWEEN from e o dia seguinte a to pega o
// período inteiro (nenhum resolved_at é igual a "YYYY-MM-DD" puro). O filtro
// por resolved_date em Go garante o limite mesmo assim.
func (d *DynamoStore) ListDoneBetween(ctx context.Context, from, to Date) ([]Occurrence, error) {
	all, err := d.query(ctx, &dynamodb.QueryInput{
		TableName:              aws.String(d.occTable),
		IndexName:              aws.String(HistoryIndex),
		KeyConditionExpression: aws.String("kind = :k AND resolved_at BETWEEN :from AND :to"),
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":k": s(KindDone), ":from": s(from.String()), ":to": s(to.AddDays(1).String()),
		},
	})
	if err != nil {
		return nil, err
	}
	out := all[:0]
	for _, o := range all {
		if inRange(o, from, to) {
			out = append(out, o)
		}
	}
	return out, nil
}

func (d *DynamoStore) GetOccurrence(ctx context.Context, taskID, due string) (Occurrence, bool, error) {
	res, err := d.db.GetItem(ctx, &dynamodb.GetItemInput{
		TableName:      aws.String(d.occTable),
		Key:            map[string]types.AttributeValue{"task_id": s(taskID), "due_date": s(due)},
		ConsistentRead: aws.Bool(true),
	})
	if err != nil {
		return Occurrence{}, false, fmt.Errorf("get occurrence %s/%s: %w", taskID, due, err)
	}
	if len(res.Item) == 0 {
		return Occurrence{}, false, nil
	}
	var o Occurrence
	if err := attributevalue.UnmarshalMap(res.Item, &o); err != nil {
		return Occurrence{}, false, fmt.Errorf("unmarshal occurrence: %w", err)
	}
	return o, true, nil
}

func (d *DynamoStore) ListHistory(ctx context.Context, f HistoryFilter, cursor string, limit int) ([]Occurrence, string, error) {
	start, err := decodeCursor(cursor)
	if err != nil {
		return nil, "", err
	}
	in := &dynamodb.QueryInput{
		TableName:                 aws.String(d.occTable),
		IndexName:                 aws.String(HistoryIndex),
		KeyConditionExpression:    aws.String("kind = :k"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":k": s(KindDone)},
		ScanIndexForward:          aws.Bool(false),
	}
	switch {
	case f.Unplanned:
		in.FilterExpression = aws.String("unplanned = :u")
		in.ExpressionAttributeValues[":u"] = &types.AttributeValueMemberBOOL{Value: true}
	case f.By != "":
		in.FilterExpression = aws.String("done_by = :p")
		in.ExpressionAttributeValues[":p"] = s(f.By)
	}
	if start != nil {
		in.ExclusiveStartKey = map[string]types.AttributeValue{}
		for k, v := range start {
			in.ExclusiveStartKey[k] = s(v)
		}
	}
	var out []Occurrence
	for {
		// Limit conta itens lidos antes do filtro: pede só o que falta
		in.Limit = aws.Int32(int32(limit - len(out)))
		res, err := d.db.Query(ctx, in)
		if err != nil {
			return nil, "", fmt.Errorf("query history: %w", err)
		}
		var page []Occurrence
		if err := attributevalue.UnmarshalListOfMaps(res.Items, &page); err != nil {
			return nil, "", fmt.Errorf("unmarshal history: %w", err)
		}
		out = append(out, page...)
		if len(res.LastEvaluatedKey) == 0 {
			return out, "", nil
		}
		if len(out) >= limit {
			next := map[string]string{}
			for k, v := range res.LastEvaluatedKey {
				if sv, ok := v.(*types.AttributeValueMemberS); ok {
					next[k] = sv.Value
				}
			}
			return out, encodeCursor(next), nil
		}
		in.ExclusiveStartKey = res.LastEvaluatedKey
	}
}

// ListUnplannedByCategory lê o history-index inteiro filtrando as
// imprevistas da categoria (só o mover e o "em uso" usam).
func (d *DynamoStore) ListUnplannedByCategory(ctx context.Context, categoryID string) ([]Occurrence, error) {
	in := &dynamodb.QueryInput{
		TableName:              aws.String(d.occTable),
		IndexName:              aws.String(HistoryIndex),
		KeyConditionExpression: aws.String("kind = :k"),
		FilterExpression:       aws.String("unplanned = :u AND category_id = :c"),
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":k": s(KindDone), ":u": &types.AttributeValueMemberBOOL{Value: true}, ":c": s(categoryID),
		},
	}
	var out []Occurrence
	for {
		res, err := d.db.Query(ctx, in)
		if err != nil {
			return nil, fmt.Errorf("query unplanned by category: %w", err)
		}
		var page []Occurrence
		if err := attributevalue.UnmarshalListOfMaps(res.Items, &page); err != nil {
			return nil, fmt.Errorf("unmarshal unplanned: %w", err)
		}
		out = append(out, page...)
		if len(res.LastEvaluatedKey) == 0 {
			return out, nil
		}
		in.ExclusiveStartKey = res.LastEvaluatedKey
	}
}

// PutUnplanned grava uma imprevista sozinha (não há tarefa para travar).
func (d *DynamoStore) PutUnplanned(ctx context.Context, occ Occurrence, mustExist bool) error {
	item, err := attributevalue.MarshalMap(occ)
	if err != nil {
		return fmt.Errorf("marshal unplanned: %w", err)
	}
	cond := "attribute_not_exists(task_id)"
	if mustExist {
		cond = "attribute_exists(task_id)"
	}
	_, err = d.db.PutItem(ctx, &dynamodb.PutItemInput{TableName: aws.String(d.occTable), Item: item, ConditionExpression: aws.String(cond)})
	var failed *types.ConditionalCheckFailedException
	switch {
	case errors.As(err, &failed) && mustExist:
		return ErrOccurrenceNotFound
	case errors.As(err, &failed):
		return errUnplannedExists
	case err != nil:
		return fmt.Errorf("put unplanned %s/%s: %w", occ.TaskID, occ.DueDate, err)
	}
	return nil
}

// DeleteUnplanned apaga uma imprevista (o Desfazer dela).
func (d *DynamoStore) DeleteUnplanned(ctx context.Context, taskID, due string) error {
	_, err := d.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{
		TableName:           aws.String(d.occTable),
		Key:                 map[string]types.AttributeValue{"task_id": s(taskID), "due_date": s(due)},
		ConditionExpression: aws.String("attribute_exists(task_id)"),
	})
	var failed *types.ConditionalCheckFailedException
	if errors.As(err, &failed) {
		return ErrOccurrenceNotFound
	}
	if err != nil {
		return fmt.Errorf("delete unplanned %s/%s: %w", taskID, due, err)
	}
	return nil
}

// Commit grava a tarefa (condição de versão) e a ocorrência numa transação.
func (d *DynamoStore) Commit(ctx context.Context, task tasks.Task, prevVersion int, occ Occurrence, deleteOcc bool) error {
	taskItem, err := attributevalue.MarshalMap(task)
	if err != nil {
		return fmt.Errorf("marshal task %s: %w", task.ID, err)
	}
	items := []types.TransactWriteItem{{Put: &types.Put{
		TableName:                 aws.String(d.tasksTable),
		Item:                      taskItem,
		ConditionExpression:       aws.String(tasks.VersionCondition),
		ExpressionAttributeValues: map[string]types.AttributeValue{":v": tasks.VersionValue(prevVersion)},
	}}}
	if deleteOcc {
		items = append(items, types.TransactWriteItem{Delete: &types.Delete{
			TableName: aws.String(d.occTable),
			Key:       map[string]types.AttributeValue{"task_id": s(occ.TaskID), "due_date": s(occ.DueDate)},
		}})
	} else {
		occItem, err := attributevalue.MarshalMap(occ)
		if err != nil {
			return fmt.Errorf("marshal occurrence: %w", err)
		}
		items = append(items, types.TransactWriteItem{Put: &types.Put{TableName: aws.String(d.occTable), Item: occItem}})
	}
	_, err = d.db.TransactWriteItems(ctx, &dynamodb.TransactWriteItemsInput{TransactItems: items})
	var canceled *types.TransactionCanceledException
	if errors.As(err, &canceled) {
		for _, r := range canceled.CancellationReasons {
			if aws.ToString(r.Code) == "ConditionalCheckFailed" {
				return tasks.ErrConflict
			}
		}
	}
	if err != nil {
		return fmt.Errorf("commit occurrence %s/%s: %w", occ.TaskID, occ.DueDate, err)
	}
	return nil
}

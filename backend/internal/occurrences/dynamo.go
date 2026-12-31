package occurrences

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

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
	BatchGetItem(ctx context.Context, in *dynamodb.BatchGetItemInput, opts ...func(*dynamodb.Options)) (*dynamodb.BatchGetItemOutput, error)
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
// período inteiro (nenhum resolved_at de feita é "YYYY-MM-DD" puro). O filtro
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
		Key:            occKeyAV(taskID, due),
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

// historyBatch é quantas feitas cada consulta lê com o filtro de categoria.
const historyBatch = 100

// ListHistory filtra pessoa e imprevistas na consulta e a categoria aqui: ela
// mora na tarefa, e a feita não a tem.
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
		if len(f.Categories) > 0 {
			in.Limit = aws.Int32(historyBatch)
		}
		res, err := d.db.Query(ctx, in)
		if err != nil {
			return nil, "", fmt.Errorf("query history: %w", err)
		}
		var page []Occurrence
		if err := attributevalue.UnmarshalListOfMaps(res.Items, &page); err != nil {
			return nil, "", fmt.Errorf("unmarshal history: %w", err)
		}
		for i, o := range page {
			if !f.match(o) {
				continue
			}
			out = append(out, o)
			if len(out) == limit && i < len(page)-1 {
				return out, encodeCursor(cursorOf(o)), nil // parou no meio do bloco
			}
		}
		if len(res.LastEvaluatedKey) == 0 {
			return out, "", nil
		}
		if len(out) == limit {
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

// ListUnplannedByCategory lê o history-index inteiro filtrando as imprevistas
// da categoria (só o mover e o "em uso" usam). As pendentes vêm antes das
// feitas: a concluída no meio da leitura vem nas duas, e não escapa.
func (d *DynamoStore) ListUnplannedByCategory(ctx context.Context, categoryID string) ([]Occurrence, error) {
	var out []Occurrence
	for _, kind := range []string{KindOpen, KindDone} {
		occs, err := d.query(ctx, &dynamodb.QueryInput{
			TableName:              aws.String(d.occTable),
			IndexName:              aws.String(HistoryIndex),
			KeyConditionExpression: aws.String("kind = :k"),
			FilterExpression:       aws.String("unplanned = :u AND category_id = :c"),
			ExpressionAttributeValues: map[string]types.AttributeValue{
				":k": s(kind), ":u": &types.AttributeValueMemberBOOL{Value: true}, ":c": s(categoryID),
			},
		})
		if err != nil {
			return nil, err
		}
		out = append(out, occs...)
	}
	return out, nil
}

// ListOpenUnplanned lê as pendentes no history-index: lá o resolved_at delas
// é a data prevista.
func (d *DynamoStore) ListOpenUnplanned(ctx context.Context, from, to string) ([]Occurrence, error) {
	in := &dynamodb.QueryInput{
		TableName:                 aws.String(d.occTable),
		IndexName:                 aws.String(HistoryIndex),
		KeyConditionExpression:    aws.String("kind = :k AND resolved_at <= :to"),
		ExpressionAttributeValues: map[string]types.AttributeValue{":k": s(KindOpen), ":to": s(to)},
	}
	if from != "" {
		in.KeyConditionExpression = aws.String("kind = :k AND resolved_at BETWEEN :from AND :to")
		in.ExpressionAttributeValues[":from"] = s(from)
	}
	return d.query(ctx, in)
}

// PutUnplanned grava uma imprevista sozinha (não há tarefa para travar).
func (d *DynamoStore) PutUnplanned(ctx context.Context, occ Occurrence, prev *Occurrence) error {
	item, err := attributevalue.MarshalMap(occ)
	if err != nil {
		return fmt.Errorf("marshal unplanned: %w", err)
	}
	in := &dynamodb.PutItemInput{TableName: aws.String(d.occTable), Item: item, ConditionExpression: aws.String("attribute_not_exists(task_id)")}
	refused := errUnplannedExists
	if prev != nil {
		old, err := attributevalue.MarshalMap(*prev)
		if err != nil {
			return fmt.Errorf("marshal unplanned: %w", err)
		}
		in.ExpressionAttributeNames = map[string]string{}
		in.ExpressionAttributeValues = map[string]types.AttributeValue{}
		var same []string
		for i, f := range []string{"status", "assignee", "duration", "category_id"} {
			name, value := fmt.Sprintf("#f%d", i), fmt.Sprintf(":f%d", i) // ":" só aceita letra e número
			in.ExpressionAttributeNames[name] = f
			if v, has := old[f]; has {
				same = append(same, name+" = "+value)
				in.ExpressionAttributeValues[value] = v
			} else {
				same = append(same, "attribute_not_exists("+name+")")
			}
		}
		in.ConditionExpression = aws.String(strings.Join(same, " AND "))
		refused = tasks.ErrConflict
	}
	_, err = d.db.PutItem(ctx, in)
	var failed *types.ConditionalCheckFailedException
	if errors.As(err, &failed) {
		return refused
	}
	if err != nil {
		return fmt.Errorf("put unplanned %s/%s: %w", occ.TaskID, occ.DueDate, err)
	}
	return nil
}

// DeleteUnplanned apaga uma imprevista de vez.
func (d *DynamoStore) DeleteUnplanned(ctx context.Context, taskID, due, status string) error {
	_, err := d.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{
		TableName:                 aws.String(d.occTable),
		Key:                       map[string]types.AttributeValue{"task_id": s(taskID), "due_date": s(due)},
		ConditionExpression:       aws.String("#s = :s"),
		ExpressionAttributeNames:  map[string]string{"#s": "status"},
		ExpressionAttributeValues: map[string]types.AttributeValue{":s": s(status)},
		// o registro que barrou diz se ela mudou ou se já não existe
		ReturnValuesOnConditionCheckFailure: types.ReturnValuesOnConditionCheckFailureAllOld,
	})
	var failed *types.ConditionalCheckFailedException
	switch {
	case errors.As(err, &failed) && len(failed.Item) > 0:
		return tasks.ErrConflict
	case errors.As(err, &failed):
		return ErrOccurrenceNotFound
	case err != nil:
		return fmt.Errorf("delete unplanned %s/%s: %w", taskID, due, err)
	}
	return nil
}

// Commit grava a tarefa (condição de versão) e as ocorrências numa transação.
func (d *DynamoStore) Commit(ctx context.Context, task tasks.Task, prevVersion int, changes ...Change) error {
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
	for _, c := range changes {
		if c.Delete {
			items = append(items, types.TransactWriteItem{Delete: &types.Delete{
				TableName: aws.String(d.occTable),
				Key:       occKeyAV(c.Occ.TaskID, c.Occ.DueDate),
			}})
			continue
		}
		occItem, err := attributevalue.MarshalMap(c.Occ)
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
		return fmt.Errorf("commit task %s: %w", task.ID, err)
	}
	return nil
}

func occKeyAV(taskID, due string) map[string]types.AttributeValue {
	return map[string]types.AttributeValue{"task_id": s(taskID), "due_date": s(due)}
}

// futureWrites é quantas escritas avulsas correm juntas.
const futureWrites = 8

// PutFuture grava cada ocorrência futura com PutItem, em paralelo (o
// BatchWriteItem não aceita condição). A condição só deixa gravar em chave
// vazia ou por cima de outra futura: um registro com estado gravado no
// meio-tempo (uma ação) ganha.
func (d *DynamoStore) PutFuture(ctx context.Context, items []Occurrence) (int, error) {
	return parallel(len(items), func(i int) (bool, error) {
		item, err := attributevalue.MarshalMap(items[i])
		if err != nil {
			return false, fmt.Errorf("marshal occurrence: %w", err)
		}
		_, err = d.db.PutItem(ctx, &dynamodb.PutItemInput{
			TableName:                aws.String(d.occTable),
			Item:                     item,
			ConditionExpression:      aws.String("attribute_not_exists(task_id) OR #s IN (:planned, :ghost)"),
			ExpressionAttributeNames: map[string]string{"#s": "status"},
			ExpressionAttributeValues: map[string]types.AttributeValue{
				":planned": s(StatusPlanned), ":ghost": s(StatusGhost),
			},
		})
		return applied(err, "put future %s/%s", items[i].TaskID, items[i].DueDate)
	})
}

// DeleteWithStatus apaga cada ocorrência com DeleteItem, em paralelo, só se
// ainda está num dos status.
func (d *DynamoStore) DeleteWithStatus(ctx context.Context, items []Occurrence, statuses ...string) (int, error) {
	keys := make([]string, len(statuses))
	for i := range statuses {
		keys[i] = fmt.Sprintf(":s%d", i)
	}
	cond := "#s IN (" + strings.Join(keys, ", ") + ")"
	return parallel(len(items), func(i int) (bool, error) {
		vals := make(map[string]types.AttributeValue, len(statuses))
		for j, st := range statuses {
			vals[keys[j]] = s(st)
		}
		_, err := d.db.DeleteItem(ctx, &dynamodb.DeleteItemInput{
			TableName:                 aws.String(d.occTable),
			Key:                       occKeyAV(items[i].TaskID, items[i].DueDate),
			ConditionExpression:       aws.String(cond),
			ExpressionAttributeNames:  map[string]string{"#s": "status"},
			ExpressionAttributeValues: vals,
		})
		return applied(err, "delete occurrence %s/%s", items[i].TaskID, items[i].DueDate)
	})
}

// applied traduz o resultado de uma escrita condicional: condição recusada
// não é erro, só não conta.
func applied(err error, format string, args ...any) (bool, error) {
	var ccf *types.ConditionalCheckFailedException
	switch {
	case errors.As(err, &ccf):
		return false, nil
	case err != nil:
		return false, fmt.Errorf(format+": %w", append(args, err)...)
	}
	return true, nil
}

// parallel roda fn(0..n-1), até futureWrites de cada vez. Devolve quantas
// fn deram true e o primeiro erro.
func parallel(n int, fn func(i int) (bool, error)) (int, error) {
	var (
		wg    sync.WaitGroup
		mu    sync.Mutex
		count int
		first error
	)
	sem := make(chan struct{}, futureWrites)
	for i := range n {
		sem <- struct{}{}
		wg.Add(1)
		go func() {
			defer func() { <-sem; wg.Done() }()
			ok, err := fn(i)
			mu.Lock()
			defer mu.Unlock()
			if ok {
				count++
			}
			if err != nil && first == nil {
				first = err
			}
		}()
	}
	wg.Wait()
	return count, first
}

// ListBetween lê as ocorrências da tarefa com due_date em [from, to].
func (d *DynamoStore) ListBetween(ctx context.Context, taskID, from, to string) ([]Occurrence, error) {
	return d.query(ctx, &dynamodb.QueryInput{
		TableName:              aws.String(d.occTable),
		KeyConditionExpression: aws.String("task_id = :t AND due_date BETWEEN :f AND :u"),
		ExpressionAttributeValues: map[string]types.AttributeValue{
			":t": s(taskID), ":f": s(from), ":u": s(to),
		},
	})
}

const (
	batchGetMax      = 100 // chaves por BatchGetItem
	batchGetAttempts = 5
)

// batchBackoff é a espera entre as tentativas das chaves não processadas,
// multiplicada pela tentativa (variável para os testes).
var batchBackoff = 50 * time.Millisecond

// OccurrencesOn lê, numa data, o item de cada tarefa com BatchGetItem (até
// 100 chaves por chamada), repetindo as chaves não processadas.
func (d *DynamoStore) OccurrencesOn(ctx context.Context, due string, taskIDs []string) ([]Occurrence, error) {
	var out []Occurrence
	for start := 0; start < len(taskIDs); start += batchGetMax {
		end := min(start+batchGetMax, len(taskIDs))
		keys := make([]map[string]types.AttributeValue, 0, end-start)
		for _, id := range taskIDs[start:end] {
			keys = append(keys, occKeyAV(id, due))
		}
		req := map[string]types.KeysAndAttributes{d.occTable: {Keys: keys}}
		for attempt := 0; len(req) > 0; attempt++ {
			if attempt == batchGetAttempts {
				return nil, errors.New("batch get occurrences: chaves não processadas")
			}
			time.Sleep(time.Duration(attempt) * batchBackoff)
			res, err := d.db.BatchGetItem(ctx, &dynamodb.BatchGetItemInput{RequestItems: req})
			if err != nil {
				return nil, fmt.Errorf("batch get occurrences: %w", err)
			}
			var page []Occurrence
			if err := attributevalue.UnmarshalListOfMaps(res.Responses[d.occTable], &page); err != nil {
				return nil, fmt.Errorf("unmarshal occurrences: %w", err)
			}
			out = append(out, page...)
			req = res.UnprocessedKeys
		}
	}
	return out, nil
}

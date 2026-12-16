package occurrences

import (
	"testing"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func TestHours(t *testing.T) {
	e := newEnv(t)
	fixedA := func(i *tasks.Input) { i.AssigneeMode = tasks.AssigneeFixed }
	e.add("t1", daily(fixedA), "2026-12-13")
	e.add("t2", daily(func(i *tasks.Input) { fixedA(i); i.Title = "Lixo"; i.ExpectedDuration = 10 }), "2026-12-14")

	// domingo 13 (fora da semana 14–20)
	e.setDay(13)
	_, err := e.svc.Complete(ctx, "t1", "2026-12-13", "user-a", nil)
	e.must(err)
	// segunda 14: A faz 20 min; B faz a tarefa de A (conta para B) com 45 min
	e.setDay(14)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-14", "user-a", nil)
	e.must(err)
	d := 45
	_, err = e.svc.Complete(ctx, "t2", "2026-12-14", "user-b", &d)
	e.must(err)
	// quarta 16: A faz e desfaz (não conta); A pula (não conta); A faz 10 min
	e.setDay(16)
	_, err = e.svc.Complete(ctx, "t1", "2026-12-16", "user-a", nil)
	e.must(err)
	_, err = e.svc.Undo(ctx, "t1", "2026-12-16")
	e.must(err)
	_, err = e.svc.Skip(ctx, "t1", "2026-12-15", "user-a")
	e.must(err)
	_, err = e.svc.Complete(ctx, "t2", "2026-12-16", "user-a", nil)
	e.must(err)
	// a tarefa excluída continua contando
	e.must(e.tasks.SoftDelete(ctx, "t2", "agora"))

	got, err := e.svc.Hours(ctx, NewDate(2026, 12, 14), NewDate(2026, 12, 20))
	e.must(err)
	want := []Total{{User: "user-a", Minutes: 30, Count: 2}, {User: "user-b", Minutes: 45, Count: 1}}
	if len(got) != 2 || got[0] != want[0] || got[1] != want[1] {
		t.Fatalf("semana = %+v, quer %+v", got, want)
	}

	got, err = e.svc.Hours(ctx, NewDate(2026, 12, 1), NewDate(2026, 12, 31))
	e.must(err)
	if got[0].Minutes != 50 || got[0].Count != 3 {
		t.Fatalf("mês = %+v", got)
	}

	got, err = e.svc.Hours(ctx, NewDate(2026, 11, 1), NewDate(2026, 11, 30))
	e.must(err)
	if len(got) != 2 || got[0] != (Total{User: "user-a"}) || got[1] != (Total{User: "user-b"}) {
		t.Fatalf("mês vazio = %+v", got)
	}
}

func TestDynamoListDoneBetween(t *testing.T) {
	inRange := occItem(t, Occurrence{TaskID: "t1", DueDate: "2026-12-14", Status: StatusDone, Kind: KindDone, DoneBy: "user-a", Duration: 20, ResolvedDate: "2026-12-14", ResolvedAt: "2026-12-14T10:00:00-03:00"})
	outside := occItem(t, Occurrence{TaskID: "t1", DueDate: "2026-12-21", Status: StatusDone, Kind: KindDone, DoneBy: "user-a", Duration: 20, ResolvedDate: "2026-12-21", ResolvedAt: "2026-12-21"})
	db := &fakeDB{pages: []*dynamodb.QueryOutput{
		{Items: []map[string]types.AttributeValue{inRange}, LastEvaluatedKey: map[string]types.AttributeValue{"kind": s("done")}},
		{Items: []map[string]types.AttributeValue{outside}},
	}}
	got, err := NewDynamoStore(db, "tasks-tb", "occ-tb").ListDoneBetween(ctx, NewDate(2026, 12, 14), NewDate(2026, 12, 20))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].DueDate != "2026-12-14" {
		t.Fatalf("feitas = %+v", got)
	}
	q := db.queries[0]
	if aws.ToString(q.IndexName) != HistoryIndex || *q.KeyConditionExpression != "kind = :k AND resolved_at BETWEEN :from AND :to" {
		t.Fatalf("query = %+v", q)
	}
	v := q.ExpressionAttributeValues
	if strVal(v[":k"]) != KindDone || strVal(v[":from"]) != "2026-12-14" || strVal(v[":to"]) != "2026-12-21" {
		t.Fatalf("valores = %v", v)
	}
	if db.queries[1].ExclusiveStartKey == nil {
		t.Fatal("não paginou")
	}
}

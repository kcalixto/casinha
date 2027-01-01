package occurrences

import (
	"fmt"
	"slices"
	"strings"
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
	dur := 45
	_, err = e.svc.Complete(ctx, "t2", "2026-12-14", "user-b", &dur)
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

	for _, c := range []struct{ from, to, want string }{
		{"2026-12-14", "2026-12-20", "a:feito=30/2,previsto=0/0 b:feito=45/1,previsto=0/0"},
		{"2026-12-01", "2026-12-31", "a:feito=50/3,previsto=0/0 b:feito=45/1,previsto=0/0"},
		{"2026-11-01", "2026-11-30", "a:feito=0/0,previsto=0/0 b:feito=0/0,previsto=0/0"},
	} {
		got, err := e.svc.Hours(ctx, d(c.from), d(c.to), false)
		e.must(err)
		if s := fmtTotals(got.Totals); s != c.want {
			t.Errorf("%s: %s, quer %s", c.from, s, c.want)
		}
	}
}

// fmtEntries resume cada entrada como "pessoa tarefa (título, categoria):
// feito=min/vezes,previsto=min/vezes", em linhas ordenadas.
func fmtEntries(es []Entry) string {
	var out []string
	for _, en := range es {
		s := fmt.Sprintf("%s %s (%s, %s): feito=%d/%d,previsto=%d/%d", short(en.User), en.TaskID, en.Title, en.CategoryID,
			en.Minutes, en.Count, en.ForecastMinutes, en.ForecastCount)
		if en.Unplanned {
			s += " imprevista"
		}
		out = append(out, s)
	}
	slices.Sort(out)
	return strings.Join(out, "\n")
}

func TestHoursEntries(t *testing.T) {
	e := newEnv(t) // 16/12
	e.add("t1", daily(nil), "2026-12-14")
	e.add("t2", daily(func(i *tasks.Input) { i.Title, i.ExpectedDuration, i.CategoryID = "Lixo", 10, "" }), "2026-12-16") // de antes das categorias
	e.unplanned("u1", nil)
	dur := 45
	for _, c := range []struct {
		task, due, by string
		dur           *int
	}{
		{"t1", "2026-12-14", "user-a", nil}, {"t1", "2026-12-15", "user-a", nil}, {"t1", "2026-12-16", "user-b", &dur},
		{"t2", "2026-12-16", "user-a", nil}, {u1, "2026-12-16", "user-b", nil},
	} {
		_, err := e.svc.Complete(ctx, c.task, c.due, c.by, c.dur)
		e.must(err)
	}
	// depois de feitas, as duas mudam de nome, t1 muda de categoria e é excluída
	t1, t2 := e.task("t1"), e.task("t2")
	t1.Title, t1.CategoryID, t2.Title = "Lavar a louça", "cat-2", "Levar o lixo"
	e.must(e.tasks.Update(ctx, t1, t1.Version))
	e.must(e.tasks.Update(ctx, t2, t2.Version))
	e.must(e.tasks.SoftDelete(ctx, "t1", "agora"))

	h, err := e.svc.Hours(ctx, d("2026-12-01"), d("2026-12-31"), false)
	e.must(err)
	want := `a t1 (Lavar a louça, cat-2): feito=40/2,previsto=0/0
a t2 (Levar o lixo, ): feito=10/1,previsto=0/0
b t1 (Lavar a louça, cat-2): feito=45/1,previsto=0/0
b unplanned:u1 (Lavar o tapete, cat-2): feito=40/1,previsto=0/0 imprevista`
	if got := fmtEntries(h.Entries); got != want {
		t.Fatalf("\n%s\nquer\n%s", got, want)
	}
	if got := fmtTotals(h.Totals); got != "a:feito=50/3,previsto=0/0 b:feito=85/2,previsto=0/0" {
		t.Fatalf("totais: %s", got)
	}
}

func TestHoursForecastEntries(t *testing.T) {
	e := newEnv(t) // quarta 16/12
	e.add("t1", daily(nil), "2026-12-15")
	e.add("c1", every2(func(i *tasks.Input) { i.Title, i.ExpectedDuration = "Lençol", 30 }), "2026-12-16") // 16 A, 18 B e 20 A fantasmas
	e.add("x1", daily(nil), "2026-12-16")
	e.must(e.svc.RefreshAll(ctx))
	e.must(e.tasks.SoftDelete(ctx, "x1", "agora")) // excluída: sem previsão
	e.unplanned("u1", nil)
	e.unplanned("u2", func(in *UnplannedInput) { in.Date, in.Assignee, in.Duration = "2026-12-19", "user-b", 15 })
	_, err := e.svc.Complete(ctx, "t1", "2026-12-16", "user-b", nil) // a atrasada é de A; 17 B, 18 A, 19 B, 20 A
	e.must(err)

	h, err := e.svc.Hours(ctx, d("2026-12-14"), d("2026-12-20"), true)
	e.must(err)
	want := `a c1 (Lençol, cat-1): feito=0/0,previsto=60/2
a t1 (Louça, cat-1): feito=0/0,previsto=60/3
a unplanned:u1 (Lavar o tapete, cat-2): feito=0/0,previsto=40/1 imprevista
b c1 (Lençol, cat-1): feito=0/0,previsto=30/1
b t1 (Louça, cat-1): feito=20/1,previsto=40/2
b unplanned:u2 (Lavar o tapete, cat-2): feito=0/0,previsto=15/1 imprevista`
	if got := fmtEntries(h.Entries); got != want {
		t.Fatalf("\n%s\nquer\n%s", got, want)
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

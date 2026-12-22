package categories

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/aws/aws-sdk-go-v2/feature/dynamodb/attributevalue"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb/types"
)

func TestEmbeddedOptions(t *testing.T) {
	if len(Colors()) != 12 || Colors()[0] != "#4F7CD9" {
		t.Fatalf("colors = %v", Colors())
	}
	icons := Icons()
	if len(icons) < 40 || icons[0] != "house" || icons[len(icons)-1] != "ellipsis" {
		t.Fatalf("icons = %v", icons)
	}
	if !ValidIcon("shopping-cart") || ValidIcon("rocket") || ValidIcon("") {
		t.Fatal("ValidIcon")
	}
	if !ValidColor("#2F9E6E") || ValidColor("#000000") || ValidColor("2F9E6E") {
		t.Fatal("ValidColor")
	}
}

func TestParseOptionsPanicsOnInvalidJSON(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("esperava panic")
		}
	}()
	parseOptions([]byte("{"))
}

func TestParseOptionsPanicsOnEmptyLists(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("esperava panic")
		}
	}()
	parseOptions([]byte(`{"colors": [], "icons": ["house"]}`))
}

func validInput() Input { return Input{Name: " Cozinha ", Color: "#2F9E6E", Icon: "chef-hat"} }

func TestValidateOK(t *testing.T) {
	in := validInput()
	if err := in.Validate(nil, ""); err != nil {
		t.Fatal(err)
	}
	if in.Name != "Cozinha" {
		t.Fatalf("name = %q", in.Name)
	}
}

func TestValidateErrors(t *testing.T) {
	existing := []Category{{ID: "c1", Input: Input{Name: "Lavanderia"}}}
	cases := []struct {
		name  string
		edit  func(*Input)
		field string
		code  string
	}{
		{"nome vazio", func(in *Input) { in.Name = "  " }, "name", ""},
		{"nome longo", func(in *Input) { in.Name = strings.Repeat("a", 31) }, "name", ""},
		{"nome repetido sem acento e caixa", func(in *Input) { in.Name = "LAVANDÉRIA" }, "name", ""},
		{"ícone fora", func(in *Input) { in.Icon = "rocket" }, "icon", CodeInvalidIcon},
		{"cor fora", func(in *Input) { in.Color = "#000000" }, "color", CodeInvalidColor},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			in := validInput()
			tc.edit(&in)
			err := in.Validate(existing, "")
			var fe *ValidationError
			if !errors.As(err, &fe) {
				t.Fatalf("err = %v", err)
			}
			if fe.Fields[tc.field] == "" {
				t.Fatalf("fields = %v", fe.Fields)
			}
			if tc.code != "" && fe.Code != tc.code {
				t.Fatalf("code = %q", fe.Code)
			}
		})
	}
}

func TestValidateSameNameIsTheCategoryBeingEdited(t *testing.T) {
	existing := []Category{{ID: "c1", Input: Input{Name: "Cozinha"}}}
	in := validInput()
	if err := in.Validate(existing, "c1"); err != nil {
		t.Fatal(err)
	}
}

func TestValidateIconComesBeforeColorInCode(t *testing.T) {
	in := Input{Name: "X", Color: "#000000", Icon: "rocket"}
	var fe *ValidationError
	if !errors.As(in.Validate(nil, ""), &fe) || fe.Code != CodeInvalidIcon || fe.Fields["color"] == "" {
		t.Fatalf("err = %+v", fe)
	}
}

func TestMemoryRepository(t *testing.T) {
	ctx := context.Background()
	m := NewMemoryRepository(Category{ID: "b", Input: Input{Name: "Banheiro"}})
	if err := m.Create(ctx, Category{ID: "a", Input: Input{Name: "área"}}); err != nil {
		t.Fatal(err)
	}
	list, _ := m.List(ctx)
	if len(list) != 2 || list[0].ID != "a" {
		t.Fatalf("list = %+v (ordena por nome sem acento)", list)
	}
	if _, err := m.Get(ctx, "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get x = %v", err)
	}
	if err := m.Update(ctx, Category{ID: "x"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update x = %v", err)
	}
	if err := m.Update(ctx, Category{ID: "a", Input: Input{Name: "Área"}}); err != nil {
		t.Fatal(err)
	}
	if err := m.Delete(ctx, "a"); err != nil {
		t.Fatal(err)
	}
	if err := m.Delete(ctx, "a"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete de novo = %v", err)
	}
}

type fakeDB struct {
	put   *dynamodb.PutItemInput
	del   *dynamodb.DeleteItemInput
	get   map[string]types.AttributeValue
	items []map[string]types.AttributeValue
	err   error
}

func (f *fakeDB) GetItem(context.Context, *dynamodb.GetItemInput, ...func(*dynamodb.Options)) (*dynamodb.GetItemOutput, error) {
	return &dynamodb.GetItemOutput{Item: f.get}, nil
}
func (f *fakeDB) PutItem(_ context.Context, in *dynamodb.PutItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.PutItemOutput, error) {
	f.put = in
	return &dynamodb.PutItemOutput{}, f.err
}
func (f *fakeDB) DeleteItem(_ context.Context, in *dynamodb.DeleteItemInput, _ ...func(*dynamodb.Options)) (*dynamodb.DeleteItemOutput, error) {
	f.del = in
	return &dynamodb.DeleteItemOutput{}, f.err
}
func (f *fakeDB) Scan(context.Context, *dynamodb.ScanInput, ...func(*dynamodb.Options)) (*dynamodb.ScanOutput, error) {
	return &dynamodb.ScanOutput{Items: f.items}, nil
}

func marshal(t *testing.T, c Category) map[string]types.AttributeValue {
	t.Helper()
	m, err := attributevalue.MarshalMap(c)
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func TestDynamoRepository(t *testing.T) {
	ctx := context.Background()
	db := &fakeDB{items: []map[string]types.AttributeValue{
		marshal(t, Category{ID: "2", Input: Input{Name: "Sala"}}),
		marshal(t, Category{ID: "1", Input: Input{Name: "Cozinha", Color: "#2F9E6E", Icon: "chef-hat"}}),
	}}
	r := NewDynamoRepository(db, "tb")
	list, err := r.List(ctx)
	if err != nil || len(list) != 2 || list[0].Name != "Cozinha" || list[0].Icon != "chef-hat" {
		t.Fatalf("list = %+v, %v", list, err)
	}

	if _, err := r.Get(ctx, "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("get vazio = %v", err)
	}
	db.get = marshal(t, Category{ID: "1", Input: Input{Name: "Cozinha"}})
	if c, err := r.Get(ctx, "1"); err != nil || c.Name != "Cozinha" {
		t.Fatalf("get = %+v, %v", c, err)
	}

	if err := r.Create(ctx, Category{ID: "3"}); err != nil || *db.put.ConditionExpression != "attribute_not_exists(id)" {
		t.Fatalf("create = %v", err)
	}
	if err := r.Update(ctx, Category{ID: "3"}); err != nil || *db.put.ConditionExpression != "attribute_exists(id)" {
		t.Fatalf("update = %v", err)
	}
	if err := r.Delete(ctx, "3"); err != nil || *db.del.ConditionExpression != "attribute_exists(id)" {
		t.Fatalf("delete = %v", err)
	}
	db.err = &types.ConditionalCheckFailedException{}
	if err := r.Update(ctx, Category{ID: "9"}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("update inexistente = %v", err)
	}
	if err := r.Delete(ctx, "9"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("delete inexistente = %v", err)
	}
}

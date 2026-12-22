package tasks

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

var known = []string{"user-a", "user-b"}

var cats = []string{"cat-1", "cat-2"}

func validInput() Input {
	return Input{
		Title:            "Lavar a louça",
		ExpectedDuration: 20,
		Effort:           EffortLight,
		Freq:             FreqWeekly,
		Interval:         1,
		RepeatFrom:       RepeatFromDue,
		Weekdays:         []int{4, 1},
		AssigneeMode:     AssigneeAlternating,
		Assignee:         "user-a",
		CategoryID:       "cat-1",
	}
}

func TestValidateOK(t *testing.T) {
	in := validInput()
	in.Title = "  Lavar a louça  "
	if err := in.Validate(known, cats); err != nil {
		t.Fatal(err)
	}
	if in.Title != "Lavar a louça" {
		t.Errorf("título não foi aparado: %q", in.Title)
	}
	if !slices.Equal(in.Weekdays, []int{1, 4}) {
		t.Errorf("dias não foram ordenados: %v", in.Weekdays)
	}
}

func TestValidateRules(t *testing.T) {
	cases := []struct {
		name  string
		edit  func(*Input)
		field string // "" = válido
	}{
		{"título vazio", func(i *Input) { i.Title = "   " }, "title"},
		{"sem categoria", func(i *Input) { i.CategoryID = "" }, "category_id"},
		{"categoria inexistente", func(i *Input) { i.CategoryID = "cat-9" }, "category_id"},
		{"outra categoria", func(i *Input) { i.CategoryID = "cat-2" }, ""},
		{"título 80", func(i *Input) { i.Title = strings.Repeat("á", 80) }, ""},
		{"título 81", func(i *Input) { i.Title = strings.Repeat("á", 81) }, "title"},
		{"duração 0", func(i *Input) { i.ExpectedDuration = 0 }, "expected_duration"},
		{"duração 1", func(i *Input) { i.ExpectedDuration = 1 }, ""},
		{"duração 120", func(i *Input) { i.ExpectedDuration = 120 }, ""},
		{"duração 121", func(i *Input) { i.ExpectedDuration = 121 }, "expected_duration"},
		{"esforço inválido", func(i *Input) { i.Effort = "extreme" }, "effort"},
		{"esforço médio", func(i *Input) { i.Effort = EffortMedium }, ""},
		{"esforço pesado", func(i *Input) { i.Effort = EffortHeavy }, ""},
		{"freq inválida", func(i *Input) { i.Freq = "hourly" }, "freq"},
		{"intervalo 0", func(i *Input) { i.Interval = 0 }, "interval"},
		{"intervalo 99", func(i *Input) { i.Interval = 99 }, ""},
		{"intervalo 100", func(i *Input) { i.Interval = 100 }, "interval"},
		{"repeat_from inválido", func(i *Input) { i.RepeatFrom = "x" }, "repeat_from"},
		{"semanal sem dias", func(i *Input) { i.Weekdays = nil }, "weekdays"},
		{"semanal dia 7", func(i *Input) { i.Weekdays = []int{7} }, "weekdays"},
		{"semanal dia -1", func(i *Input) { i.Weekdays = []int{-1} }, "weekdays"},
		{"semanal dia repetido", func(i *Input) { i.Weekdays = []int{1, 1} }, "weekdays"},
		{"semanal com month_day", func(i *Input) { i.MonthDay = 3 }, "month_day"},
		{"diária", func(i *Input) { i.Freq = FreqDaily; i.Weekdays = nil }, ""},
		{"diária com dias", func(i *Input) { i.Freq = FreqDaily }, "weekdays"},
		{"mensal", func(i *Input) { i.Freq = FreqMonthly; i.Weekdays = nil; i.MonthDay = 31 }, ""},
		{"mensal sem dia", func(i *Input) { i.Freq = FreqMonthly; i.Weekdays = nil }, "month_day"},
		{"mensal dia 32", func(i *Input) { i.Freq = FreqMonthly; i.Weekdays = nil; i.MonthDay = 32 }, "month_day"},
		{"mensal com mês", func(i *Input) { i.Freq = FreqMonthly; i.Weekdays = nil; i.MonthDay = 1; i.Month = 2 }, "month"},
		{"anual", func(i *Input) { i.Freq = FreqYearly; i.Weekdays = nil; i.MonthDay = 15; i.Month = 12 }, ""},
		{"anual 29/2", func(i *Input) { i.Freq = FreqYearly; i.Weekdays = nil; i.MonthDay = 29; i.Month = 2 }, ""},
		{"anual 30/2", func(i *Input) { i.Freq = FreqYearly; i.Weekdays = nil; i.MonthDay = 30; i.Month = 2 }, "month_day"},
		{"anual 31/4", func(i *Input) { i.Freq = FreqYearly; i.Weekdays = nil; i.MonthDay = 31; i.Month = 4 }, "month_day"},
		{"anual sem mês", func(i *Input) { i.Freq = FreqYearly; i.Weekdays = nil; i.MonthDay = 1 }, "month"},
		{"conclusão sem dias", func(i *Input) { i.RepeatFrom = RepeatFromCompletion; i.Weekdays = nil }, ""},
		{"conclusão com dias", func(i *Input) { i.RepeatFrom = RepeatFromCompletion }, "weekdays"},
		{"conclusão mensal com dia", func(i *Input) {
			i.RepeatFrom = RepeatFromCompletion
			i.Freq = FreqMonthly
			i.Weekdays = nil
			i.MonthDay = 5
		}, "month_day"},
		{"modo inválido", func(i *Input) { i.AssigneeMode = "x" }, "assignee_mode"},
		{"fixa", func(i *Input) { i.AssigneeMode = AssigneeFixed; i.Assignee = "user-b" }, ""},
		{"pessoa desconhecida", func(i *Input) { i.Assignee = "user-z" }, "assignee"},
		{"pessoa vazia", func(i *Input) { i.Assignee = "" }, "assignee"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			in := validInput()
			c.edit(&in)
			err := in.Validate(known, cats)
			if c.field == "" {
				if err != nil {
					t.Fatalf("esperava válido, veio %v", err)
				}
				return
			}
			var fe FieldErrors
			if !errors.As(err, &fe) {
				t.Fatalf("esperava FieldErrors, veio %v", err)
			}
			if fe[c.field] == "" {
				t.Fatalf("esperava erro em %s, veio %v", c.field, fe)
			}
		})
	}
}

func TestScheduleChanged(t *testing.T) {
	base := validInput()
	same := base
	same.Title, same.ExpectedDuration, same.Effort, same.Assignee, same.AssigneeMode = "Outro", 99, EffortHeavy, "user-b", AssigneeFixed
	if ScheduleChanged(base, same) {
		t.Error("título, duração, esforço e responsável não mudam a repetição")
	}
	for name, edit := range map[string]func(*Input){
		"freq":        func(i *Input) { i.Freq = FreqDaily },
		"interval":    func(i *Input) { i.Interval = 2 },
		"weekdays":    func(i *Input) { i.Weekdays = []int{0} },
		"month_day":   func(i *Input) { i.MonthDay = 3 },
		"month":       func(i *Input) { i.Month = 3 },
		"repeat_from": func(i *Input) { i.RepeatFrom = RepeatFromCompletion },
	} {
		other := base
		other.Weekdays = slices.Clone(base.Weekdays)
		edit(&other)
		if !ScheduleChanged(base, other) {
			t.Errorf("%s deveria mudar a repetição", name)
		}
	}
}

// Package tasks guarda as tarefas da casa (o cadastro, não as ocorrências).
package tasks

import (
	"fmt"
	"slices"
	"sort"
	"strings"
	"time"
	"unicode/utf8"
)

const (
	EffortLight  = "light"
	EffortMedium = "medium"
	EffortHeavy  = "heavy"

	FreqDaily   = "daily"
	FreqWeekly  = "weekly"
	FreqMonthly = "monthly"
	FreqYearly  = "yearly"

	// RepeatFromDue repete pela data prevista; RepeatFromCompletion conta a
	// partir de quando foi feita (ou pulada).
	RepeatFromDue        = "due"
	RepeatFromCompletion = "completion"

	AssigneeFixed       = "fixed"
	AssigneeAlternating = "alternating"

	MaxTitle    = 80
	MaxDuration = 120
	MaxInterval = 99

	// MsgCategory vale para tarefa e para tarefa imprevista.
	MsgCategory = "Escolha a categoria."
)

// Input são os campos editáveis de uma tarefa.
type Input struct {
	Title            string `json:"title" dynamodbav:"title"`
	ExpectedDuration int    `json:"expected_duration" dynamodbav:"expected_duration"` // minutos
	Effort           string `json:"effort" dynamodbav:"effort"`
	Freq             string `json:"freq" dynamodbav:"freq"`
	Interval         int    `json:"interval" dynamodbav:"interval"`
	RepeatFrom       string `json:"repeat_from" dynamodbav:"repeat_from"`
	Weekdays         []int  `json:"weekdays,omitempty" dynamodbav:"weekdays,omitempty"` // 0 = domingo
	MonthDay         int    `json:"month_day,omitempty" dynamodbav:"month_day,omitempty"`
	Month            int    `json:"month,omitempty" dynamodbav:"month,omitempty"`
	AssigneeMode     string `json:"assignee_mode" dynamodbav:"assignee_mode"`
	// Assignee é a pessoa fixa ou, na alternada, de quem é a vez.
	Assignee string `json:"assignee" dynamodbav:"assignee"`
	// CategoryID é obrigatória ao salvar; tarefa antiga pode não ter.
	CategoryID string `json:"category_id" dynamodbav:"category_id,omitempty"`
}

type Task struct {
	ID string `json:"id" dynamodbav:"id"`
	Input
	// StartDate (YYYY-MM-DD, America/Sao_Paulo) ancora o "a cada N".
	StartDate string `json:"start_date" dynamodbav:"start_date"`
	CreatedBy string `json:"created_by" dynamodbav:"created_by"`
	CreatedAt string `json:"created_at" dynamodbav:"created_at"`
	UpdatedAt string `json:"updated_at" dynamodbav:"updated_at"`
	// DeletedAt marca a exclusão virtual; vazio = ativa.
	DeletedAt string `json:"deleted_at,omitempty" dynamodbav:"deleted_at,omitempty"`

	// Estado das ocorrências (mantido por internal/occurrences).
	// SettledThrough: pela data prevista, toda data da série até aqui está resolvida.
	SettledThrough string `json:"settled_through,omitempty" dynamodbav:"settled_through,omitempty"`
	// NextDue: a partir da conclusão, a única ocorrência pendente.
	NextDue string `json:"next_due,omitempty" dynamodbav:"next_due,omitempty"`
	// LastResolved: due_date da última ocorrência resolvida (o Desfazer só vale para ela).
	LastResolved string `json:"last_resolved,omitempty" dynamodbav:"last_resolved,omitempty"`
	// RuleStart: desde quando vale a regra de repetição atual (âncora da
	// série). Vazio = StartDate. O PUT grava quando a regra muda.
	RuleStart string `json:"rule_start,omitempty" dynamodbav:"rule_start,omitempty"`
	// TurnSynced (alternada pela data prevista): até que data as feitas
	// antecipadas já entraram na vez guardada em Assignee. As antecipadas
	// depois dela e até hoje ainda contam na vez de hoje.
	TurnSynced string `json:"-" dynamodbav:"turn_synced,omitempty"`
	// Version é a trava otimista: toda escrita confere a anterior e soma 1.
	Version int `json:"version" dynamodbav:"version"`
}

// ScheduleChanged diz se a regra de repetição mudou entre a e b (o que
// recomeça a contagem das ocorrências).
func ScheduleChanged(a, b Input) bool {
	return a.Freq != b.Freq || a.Interval != b.Interval || a.RepeatFrom != b.RepeatFrom ||
		a.MonthDay != b.MonthDay || a.Month != b.Month || !slices.Equal(a.Weekdays, b.Weekdays)
}

// FieldErrors mapeia campo → mensagem para a tela.
type FieldErrors map[string]string

func (f FieldErrors) Error() string {
	keys := make([]string, 0, len(f))
	for k := range f {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	parts := make([]string, len(keys))
	for i, k := range keys {
		parts[i] = k + ": " + f[k]
	}
	return "dados inválidos (" + strings.Join(parts, "; ") + ")"
}

// CheckTitle apara o título e devolve a mensagem de erro ("" = válido).
// Vale para tarefa e para tarefa imprevista.
func CheckTitle(title string) (string, string) {
	title = strings.TrimSpace(title)
	switch n := utf8.RuneCountInString(title); {
	case n == 0:
		return title, "Dê um nome à tarefa."
	case n > MaxTitle:
		return title, fmt.Sprintf("Use até %d caracteres.", MaxTitle)
	}
	return title, ""
}

// Validate normaliza (apara o título, ordena os dias) e confere as regras.
// categoryIDs são as categorias cadastradas.
func (in *Input) Validate(knownAliases, categoryIDs []string) error {
	fe := FieldErrors{}
	var msg string
	if in.Title, msg = CheckTitle(in.Title); msg != "" {
		fe["title"] = msg
	}
	if in.ExpectedDuration < 1 || in.ExpectedDuration > MaxDuration {
		fe["expected_duration"] = fmt.Sprintf("A duração vai de 1 a %d minutos.", MaxDuration)
	}
	if !slices.Contains([]string{EffortLight, EffortMedium, EffortHeavy}, in.Effort) {
		fe["effort"] = "Escolha o esforço."
	}
	if in.Interval < 1 || in.Interval > MaxInterval {
		fe["interval"] = fmt.Sprintf("O intervalo vai de 1 a %d.", MaxInterval)
	}
	if !slices.Contains([]string{RepeatFromDue, RepeatFromCompletion}, in.RepeatFrom) {
		fe["repeat_from"] = "Escolha como contar a próxima."
	}
	in.validateSchedule(fe)
	if !slices.Contains([]string{AssigneeFixed, AssigneeAlternating}, in.AssigneeMode) {
		fe["assignee_mode"] = "Escolha fixa ou alternada."
	}
	if !slices.Contains(knownAliases, in.Assignee) {
		fe["assignee"] = "Escolha quem faz."
	}
	if in.CategoryID == "" || !slices.Contains(categoryIDs, in.CategoryID) {
		fe["category_id"] = MsgCategory
	}
	if len(fe) > 0 {
		return fe
	}
	return nil
}

// validateSchedule confere dias da semana, dia do mês e mês conforme a
// frequência. Contando a partir da conclusão, nenhum deles se aplica.
func (in *Input) validateSchedule(fe FieldErrors) {
	notApplicable := "Não se aplica a esta repetição."
	wantWeekdays, wantMonthDay, wantMonth := false, false, false
	if in.RepeatFrom == RepeatFromDue {
		switch in.Freq {
		case FreqWeekly:
			wantWeekdays = true
		case FreqMonthly:
			wantMonthDay = true
		case FreqYearly:
			wantMonthDay, wantMonth = true, true
		}
	}
	if !slices.Contains([]string{FreqDaily, FreqWeekly, FreqMonthly, FreqYearly}, in.Freq) {
		fe["freq"] = "Escolha a repetição."
		return
	}

	switch {
	case wantWeekdays:
		if len(in.Weekdays) == 0 {
			fe["weekdays"] = "Escolha pelo menos um dia."
			break
		}
		seen := map[int]bool{}
		for _, d := range in.Weekdays {
			if d < 0 || d > 6 || seen[d] {
				fe["weekdays"] = "Dias da semana inválidos."
				break
			}
			seen[d] = true
		}
		slices.Sort(in.Weekdays)
	case len(in.Weekdays) > 0:
		fe["weekdays"] = notApplicable
	}

	switch {
	case wantMonth:
		if in.Month < 1 || in.Month > 12 {
			fe["month"] = "Escolha o mês."
		}
	case in.Month != 0:
		fe["month"] = notApplicable
	}

	switch {
	case wantMonthDay:
		maxDay := 31
		if wantMonth && in.Month >= 1 && in.Month <= 12 {
			maxDay = daysIn(in.Month)
		}
		if in.MonthDay < 1 || in.MonthDay > maxDay {
			fe["month_day"] = "Escolha um dia válido."
		}
	case in.MonthDay != 0:
		fe["month_day"] = notApplicable
	}
}

// daysIn conta os dias do mês num ano bissexto (29/2 é aceito).
func daysIn(month int) int {
	return time.Date(2024, time.Month(month)+1, 0, 0, 0, 0, 0, time.UTC).Day()
}

// Package occurrences calcula e resolve as ocorrências das tarefas
// (pendente, atrasada, feita, pulada, delegada).
package occurrences

import (
	"slices"
	"time"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

// Date é um dia do calendário, sem hora nem fuso (YYYY-MM-DD).
type Date struct{ t time.Time } // sempre meia-noite UTC

func NewDate(year int, month time.Month, day int) Date {
	return Date{time.Date(year, month, day, 0, 0, 0, 0, time.UTC)}
}

// DateOf é o dia de t no fuso de t.
func DateOf(t time.Time) Date {
	y, m, dd := t.Date()
	return NewDate(y, m, dd)
}

func ParseDate(s string) (Date, error) {
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return Date{}, err
	}
	return Date{t}, nil
}

func (d Date) String() string       { return d.t.Format(time.DateOnly) }
func (d Date) IsZero() bool         { return d.t.IsZero() }
func (d Date) AddDays(n int) Date   { return Date{d.t.AddDate(0, 0, n)} }
func (d Date) Before(o Date) bool   { return d.t.Before(o.t) }
func (d Date) After(o Date) bool    { return d.t.After(o.t) }
func (d Date) Compare(o Date) int   { return d.t.Compare(o.t) }
func (d Date) Weekday() int         { return int(d.t.Weekday()) }
func (d Date) Year() int            { return d.t.Year() }
func (d Date) Month() int           { return int(d.t.Month()) }
func (d Date) Day() int             { return d.t.Day() }
func (d Date) daysSince(o Date) int { return int(d.t.Sub(o.t).Hours() / 24) }
func (d Date) monthIndex() int      { return d.Year()*12 + d.Month() - 1 }
func (d Date) weekStart() Date      { return d.AddDays(-d.Weekday()) }
func daysIn(year, month int) int {
	return time.Date(year, time.Month(month)+1, 0, 0, 0, 0, 0, time.UTC).Day()
}
func clampDay(year, month, day int) int { return min(day, daysIn(year, month)) }

// matches diz se d é uma data da série (pela data prevista) ancorada em start.
func matches(in tasks.Input, start, d Date) bool {
	if d.Before(start) {
		return false
	}
	n := max(in.Interval, 1)
	switch in.Freq {
	case tasks.FreqDaily:
		return d.daysSince(start)%n == 0
	case tasks.FreqWeekly:
		weeks := d.weekStart().daysSince(start.weekStart()) / 7
		return weeks%n == 0 && slices.Contains(in.Weekdays, d.Weekday())
	case tasks.FreqMonthly:
		months := d.monthIndex() - start.monthIndex()
		return months%n == 0 && d.Day() == clampDay(d.Year(), d.Month(), in.MonthDay)
	case tasks.FreqYearly:
		years := d.Year() - start.Year()
		return years%n == 0 && d.Month() == in.Month && d.Day() == clampDay(d.Year(), d.Month(), in.MonthDay)
	}
	return false
}

// Dates lista as datas da série entre from e to (inclusive), em ordem.
func Dates(in tasks.Input, start, from, to Date) []Date {
	if from.Before(start) {
		from = start
	}
	var out []Date
	for cur := from; !cur.After(to); cur = cur.AddDays(1) {
		if matches(in, start, cur) {
			out = append(out, cur)
		}
	}
	return out
}

// maxSearchDays cobre "a cada 99 anos".
const maxSearchDays = 100 * 366

// FirstOnOrAfter é a primeira data da série em from ou depois.
// Devolve a data zero se não houver (regra inválida).
func FirstOnOrAfter(in tasks.Input, start, from Date) Date {
	if from.Before(start) {
		from = start
	}
	for i, cur := 0, from; i < maxSearchDays; i, cur = i+1, cur.AddDays(1) {
		if matches(in, start, cur) {
			return cur
		}
	}
	return Date{}
}

// WindowEnd é o último dia da janela de projeção: o fim do 3º mês depois
// do mês de today (em 22/12, 31/03).
func WindowEnd(today Date) Date {
	idx := today.monthIndex() + 3
	y, m := idx/12, idx%12+1
	return NewDate(y, time.Month(m), daysIn(y, m))
}

// AddInterval soma N unidades da frequência (repetição a partir da
// conclusão). Mês e ano curtos levam ao último dia: 31/1 + 1 mês = 28/2.
func AddInterval(freq string, n int, from Date) Date {
	switch freq {
	case tasks.FreqDaily:
		return from.AddDays(n)
	case tasks.FreqWeekly:
		return from.AddDays(7 * n)
	case tasks.FreqMonthly:
		return addMonths(from, n)
	case tasks.FreqYearly:
		return addMonths(from, 12*n)
	}
	return from
}

func addMonths(d Date, n int) Date {
	idx := d.monthIndex() + n
	y, m := idx/12, idx%12+1
	return NewDate(y, time.Month(m), clampDay(y, m, d.Day()))
}

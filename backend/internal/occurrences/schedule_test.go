package occurrences

import (
	"slices"
	"strings"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/tasks"
)

func d(s string) Date {
	v, err := ParseDate(s)
	if err != nil {
		panic(err)
	}
	return v
}

func fmtDates(ds []Date) string {
	out := make([]string, len(ds))
	for i, v := range ds {
		out[i] = v.String()
	}
	return strings.Join(out, " ")
}

func TestDateBasics(t *testing.T) {
	if _, err := ParseDate("2026-02-30"); err == nil {
		t.Error("30/2 deveria ser inválido")
	}
	if _, err := ParseDate("lixo"); err == nil {
		t.Error("lixo deveria ser inválido")
	}
	if got := d("2026-12-31").AddDays(1).String(); got != "2027-01-01" {
		t.Errorf("AddDays = %s", got)
	}
	if !d("2026-12-01").Before(d("2026-12-02")) || d("2026-12-02").Before(d("2026-12-02")) {
		t.Error("Before errado")
	}
	if d("2026-12-15").Weekday() != 2 {
		t.Error("15/12/2026 é terça")
	}
}

func TestDates(t *testing.T) {
	cases := []struct {
		name     string
		in       tasks.Input
		start    string
		from, to string
		want     string
	}{
		{"diária", tasks.Input{Freq: "daily", Interval: 1}, "2026-12-10", "2026-12-12", "2026-12-14",
			"2026-12-12 2026-12-13 2026-12-14"},
		{"a cada 3 dias ancorada no início", tasks.Input{Freq: "daily", Interval: 3}, "2026-12-10", "2026-12-11", "2026-12-20",
			"2026-12-13 2026-12-16 2026-12-19"},
		{"from antes do início", tasks.Input{Freq: "daily", Interval: 1}, "2026-12-10", "2026-12-01", "2026-12-11",
			"2026-12-10 2026-12-11"},
		// 15/12/2026 é terça; semana começa no domingo 13/12
		{"semanal seg e qui", tasks.Input{Freq: "weekly", Interval: 1, Weekdays: []int{1, 4}}, "2026-12-15", "2026-12-13", "2026-12-31",
			"2026-12-17 2026-12-21 2026-12-24 2026-12-28 2026-12-31"},
		{"quinzenal ancorada na semana do início", tasks.Input{Freq: "weekly", Interval: 2, Weekdays: []int{1, 4}}, "2026-12-15", "2026-12-13", "2027-01-10",
			"2026-12-17 2026-12-28 2026-12-31"},
		{"mensal dia 31 em mês curto", tasks.Input{Freq: "monthly", Interval: 1, MonthDay: 31}, "2026-12-15", "2026-12-01", "2027-04-30",
			"2026-12-31 2027-01-31 2027-02-28 2027-03-31 2027-04-30"},
		{"trimestral", tasks.Input{Freq: "monthly", Interval: 3, MonthDay: 10}, "2026-12-15", "2026-12-01", "2027-12-31",
			"2027-03-10 2027-06-10 2027-09-10 2027-12-10"},
		{"mensal no próprio dia do início", tasks.Input{Freq: "monthly", Interval: 1, MonthDay: 15}, "2026-12-15", "2026-12-15", "2027-01-31",
			"2026-12-15 2027-01-15"},
		{"anual 29/2", tasks.Input{Freq: "yearly", Interval: 1, Month: 2, MonthDay: 29}, "2026-12-15", "2026-12-01", "2029-03-01",
			"2027-02-28 2028-02-29 2029-02-28"},
		{"bienal", tasks.Input{Freq: "yearly", Interval: 2, Month: 12, MonthDay: 1}, "2026-11-01", "2026-01-01", "2031-01-01",
			"2026-12-01 2028-12-01 2030-12-01"},
		{"intervalo vazio", tasks.Input{Freq: "daily", Interval: 1}, "2026-12-10", "2026-12-14", "2026-12-13", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got := fmtDates(Dates(c.in, d(c.start), d(c.from), d(c.to)))
			if got != c.want {
				t.Fatalf("\n got %s\nwant %s", got, c.want)
			}
		})
	}
}

func TestFirstOnOrAfter(t *testing.T) {
	weekly := tasks.Input{Freq: "weekly", Interval: 1, Weekdays: []int{4}}
	if got := FirstOnOrAfter(weekly, d("2026-12-15"), d("2026-12-15")); got.String() != "2026-12-17" {
		t.Errorf("semanal quinta a partir de terça = %s", got)
	}
	yearly := tasks.Input{Freq: "yearly", Interval: 5, Month: 1, MonthDay: 1}
	if got := FirstOnOrAfter(yearly, d("2026-12-15"), d("2026-12-15")); got.String() != "2031-01-01" {
		t.Errorf("a cada 5 anos em 1/1 = %s", got)
	}
}

func TestAddInterval(t *testing.T) {
	cases := []struct {
		freq string
		n    int
		from string
		want string
	}{
		{"daily", 3, "2026-12-30", "2027-01-02"},
		{"weekly", 2, "2026-12-15", "2026-12-29"},
		{"monthly", 1, "2027-01-31", "2027-02-28"},
		{"monthly", 2, "2026-12-31", "2027-02-28"},
		{"yearly", 1, "2028-02-29", "2029-02-28"},
	}
	for _, c := range cases {
		if got := AddInterval(c.freq, c.n, d(c.from)).String(); got != c.want {
			t.Errorf("AddInterval(%s, %d, %s) = %s, quer %s", c.freq, c.n, c.from, got, c.want)
		}
	}
}

func TestDatesAreSorted(t *testing.T) {
	ds := Dates(tasks.Input{Freq: "weekly", Interval: 1, Weekdays: []int{6, 0, 3}}, d("2026-12-01"), d("2026-12-01"), d("2026-12-31"))
	if !slices.IsSortedFunc(ds, func(a, b Date) int { return a.Compare(b) }) || len(ds) == 0 {
		t.Fatalf("datas fora de ordem: %v", fmtDates(ds))
	}
}

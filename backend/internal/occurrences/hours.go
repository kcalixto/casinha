package occurrences

import (
	"context"
	"fmt"
)

// Total é o tempo de uma pessoa num período (painel de horas): o feito e,
// com AddForecast, o previsto.
type Total struct {
	User    string `json:"user"`
	Minutes int    `json:"minutes"`
	Count   int    `json:"count"`

	ForecastMinutes int `json:"forecast_minutes,omitempty"`
	ForecastCount   int `json:"forecast_count,omitempty"`
}

// Hours soma as feitas com resolved_date em [from, to] por done_by, um total
// por alias (na ordem de s.Aliases), com zero para quem não fez nada. Feita
// de tarefa excluída conta: o tempo foi trabalhado.
func (s *Service) Hours(ctx context.Context, from, to Date) ([]Total, error) {
	done, err := s.Store.ListDoneBetween(ctx, from, to)
	if err != nil {
		return nil, fmt.Errorf("hours: %w", err)
	}
	out := make([]Total, len(s.Aliases))
	idx := make(map[string]int, len(s.Aliases))
	for i, a := range s.Aliases {
		out[i] = Total{User: a}
		idx[a] = i
	}
	for _, o := range done {
		i, ok := idx[o.DoneBy]
		if !ok || o.Status != StatusDone {
			continue
		}
		out[i].Minutes += o.Duration
		out[i].Count++
	}
	return out, nil
}

// inRange diz se a feita foi resolvida entre from e to (inclusive).
func inRange(o Occurrence, from, to Date) bool {
	return o.ResolvedDate >= from.String() && o.ResolvedDate <= to.String()
}

// Package lambdaevent separa o que chega na Lambda: um job agendado (o
// EventBridge manda {"job": "<nome>"}) ou uma requisição do HTTP API.
package lambdaevent

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/aws/aws-lambda-go/events"
)

// Job é um job agendado. Erro faz a Lambda tentar de novo (jobs idempotentes).
type Job func(context.Context) error

// HTTP atende uma requisição do HTTP API (payload v2).
type HTTP func(context.Context, events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, error)

// Handler devolve o handler da Lambda para lambda.Start.
func Handler(http HTTP, jobs map[string]Job) func(context.Context, json.RawMessage) (any, error) {
	return func(ctx context.Context, raw json.RawMessage) (any, error) {
		var probe struct {
			Job string `json:"job"`
		}
		if err := json.Unmarshal(raw, &probe); err != nil {
			return nil, fmt.Errorf("evento inválido: %w", err)
		}
		if probe.Job != "" {
			job, ok := jobs[probe.Job]
			if !ok {
				return nil, fmt.Errorf("job desconhecido: %q", probe.Job)
			}
			return nil, job(ctx)
		}
		var req events.APIGatewayV2HTTPRequest
		if err := json.Unmarshal(raw, &req); err != nil {
			return nil, fmt.Errorf("requisição inválida: %w", err)
		}
		return http(ctx, req)
	}
}

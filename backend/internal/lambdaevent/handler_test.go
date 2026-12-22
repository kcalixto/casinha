package lambdaevent

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/aws/aws-lambda-go/events"
)

type calls struct {
	http []events.APIGatewayV2HTTPRequest
	jobs []string
}

func (c *calls) handler(jobErr error) func(context.Context, json.RawMessage) (any, error) {
	return Handler(
		func(_ context.Context, req events.APIGatewayV2HTTPRequest) (events.APIGatewayV2HTTPResponse, error) {
			c.http = append(c.http, req)
			return events.APIGatewayV2HTTPResponse{StatusCode: 200}, nil
		},
		map[string]Job{"refresh-future": func(context.Context) error { c.jobs = append(c.jobs, "refresh-future"); return jobErr }},
	)
}

func TestScheduledJob(t *testing.T) {
	c := &calls{}
	if _, err := c.handler(nil)(context.Background(), json.RawMessage(`{"job":"refresh-future"}`)); err != nil {
		t.Fatal(err)
	}
	if len(c.jobs) != 1 || len(c.http) != 0 {
		t.Fatalf("calls = %+v", c)
	}
	boom := errors.New("boom")
	if _, err := c.handler(boom)(context.Background(), json.RawMessage(`{"job":"refresh-future"}`)); !errors.Is(err, boom) {
		t.Fatalf("erro do job: %v", err)
	}
	if _, err := c.handler(nil)(context.Background(), json.RawMessage(`{"job":"outro"}`)); err == nil {
		t.Fatal("job desconhecido deveria falhar")
	}
}

func TestHTTPRequest(t *testing.T) {
	c := &calls{}
	raw := `{"version":"2.0","rawPath":"/today","requestContext":{"http":{"method":"GET","path":"/today"}}}`
	out, err := c.handler(nil)(context.Background(), json.RawMessage(raw))
	if err != nil {
		t.Fatal(err)
	}
	if len(c.http) != 1 || c.http[0].RawPath != "/today" || c.http[0].RequestContext.HTTP.Method != "GET" || len(c.jobs) != 0 {
		t.Fatalf("calls = %+v", c)
	}
	if res, ok := out.(events.APIGatewayV2HTTPResponse); !ok || res.StatusCode != 200 {
		t.Fatalf("resposta = %#v", out)
	}
}

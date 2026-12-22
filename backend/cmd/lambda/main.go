// Handler da Lambda: todas as rotas num só gin, via payload v2 do HTTP API,
// e o job agendado que regrava as ocorrências futuras.
package main

import (
	"context"
	"log"

	"github.com/aws/aws-lambda-go/lambda"
	ginadapter "github.com/awslabs/aws-lambda-go-api-proxy/gin"

	"github.com/kcalixto/casinha/backend/internal/app"
	"github.com/kcalixto/casinha/backend/internal/lambdaevent"
)

func main() {
	a, err := app.Build(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	lambda.Start(lambdaevent.Handler(ginadapter.NewV2(a.Router).ProxyWithContext, map[string]lambdaevent.Job{
		"refresh-future": a.Occurrences.RefreshAll,
	}))
}

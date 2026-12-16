// Handler da Lambda: todas as rotas num só gin, via payload v2 do HTTP API.
package main

import (
	"context"
	"log"

	"github.com/aws/aws-lambda-go/lambda"
	ginadapter "github.com/awslabs/aws-lambda-go-api-proxy/gin"

	"github.com/kcalixto/casinha/backend/internal/app"
)

func main() {
	router, err := app.Build(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	lambda.Start(ginadapter.NewV2(router).ProxyWithContext)
}

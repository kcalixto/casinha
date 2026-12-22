// Package app liga config, AWS e router. Usado pela Lambda e pelo servidor local.
package app

import (
	"context"
	"fmt"

	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/dynamodb"
	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/categories"
	"github.com/kcalixto/casinha/backend/internal/config"
	"github.com/kcalixto/casinha/backend/internal/httpapi"
	"github.com/kcalixto/casinha/backend/internal/occurrences"
	"github.com/kcalixto/casinha/backend/internal/push"
	"github.com/kcalixto/casinha/backend/internal/tasks"
	"github.com/kcalixto/casinha/backend/internal/users"
)

// App é a API e o que os jobs agendados usam.
type App struct {
	Router      *gin.Engine
	Occurrences *occurrences.Service
}

func Build(ctx context.Context) (*App, error) {
	cfg, err := config.Load()
	if err != nil {
		return nil, err
	}
	awsCfg, err := awsconfig.LoadDefaultConfig(ctx, awsconfig.WithRegion("sa-east-1"))
	if err != nil {
		return nil, fmt.Errorf("aws config: %w", err)
	}
	db := dynamodb.NewFromConfig(awsCfg)
	subs := push.NewDynamoRepository(db, cfg.PushTable)
	subject := "https://localhost"
	if cfg.SiteCdnDomain != "" {
		subject = "https://" + cfg.SiteCdnDomain
	}
	deps := httpapi.Deps{
		Auth:        auth.New(auth.Config{Passwords: cfg.Passwords(), Secret: []byte(cfg.JWTSecret)}),
		Users:       users.NewDynamoRepository(db, cfg.UsersTable),
		Tasks:       tasks.NewDynamoRepository(db, cfg.TasksTable),
		Occurrences: occurrences.NewDynamoStore(db, cfg.TasksTable, cfg.OccurrencesTable),
		Categories:  categories.NewDynamoRepository(db, cfg.CategoriesTable),
		Push:        subs,
		Notifier: &push.Notifier{
			Subs:   subs,
			Sender: push.WebPushSender{PrivateKey: cfg.VAPIDPrivateKey, PublicKey: cfg.VAPIDPublicKey, Subject: subject},
		},
		SiteCdnDomain: cfg.SiteCdnDomain,
	}
	return &App{Router: httpapi.NewRouter(deps), Occurrences: httpapi.NewService(deps)}, nil
}

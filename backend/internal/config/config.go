// Package config lê a configuração do ambiente. Na Lambda os valores vêm do
// serverless.yml (segredos do SSM resolvidos em deploy-time); local, do .env.
package config

import (
	"fmt"
	"os"
	"strings"
)

type Config struct {
	Stage            string
	UsersTable       string
	TasksTable       string
	OccurrencesTable string
	CategoriesTable  string
	UserAPass        string
	UserBPass        string
	JWTSecret        string
	SiteCdnDomain    string
	PushTable        string
	VAPIDPrivateKey  string
	VAPIDPublicKey   string
}

func Load() (Config, error) {
	c := Config{
		Stage:            os.Getenv("STAGE"),
		UsersTable:       os.Getenv("USERS_TABLE_NAME"),
		TasksTable:       os.Getenv("TASKS_TABLE_NAME"),
		OccurrencesTable: os.Getenv("OCCURRENCES_TABLE_NAME"),
		CategoriesTable:  os.Getenv("CATEGORIES_TABLE_NAME"),
		UserAPass:        os.Getenv("USER_A_PASS"),
		UserBPass:        os.Getenv("USER_B_PASS"),
		JWTSecret:        os.Getenv("JWT_SECRET"),
		SiteCdnDomain:    os.Getenv("SITE_CDN_DOMAIN"),
		PushTable:        os.Getenv("PUSH_TABLE_NAME"),
		VAPIDPrivateKey:  os.Getenv("VAPID_PRIVATE_KEY"),
		VAPIDPublicKey:   os.Getenv("VAPID_PUBLIC_KEY"),
	}
	var missing []string
	for name, v := range map[string]string{
		"USERS_TABLE_NAME":       c.UsersTable,
		"TASKS_TABLE_NAME":       c.TasksTable,
		"OCCURRENCES_TABLE_NAME": c.OccurrencesTable,
		"CATEGORIES_TABLE_NAME":  c.CategoriesTable,
		"USER_A_PASS":            c.UserAPass,
		"USER_B_PASS":            c.UserBPass,
		"JWT_SECRET":             c.JWTSecret,
		"PUSH_TABLE_NAME":        c.PushTable,
		"VAPID_PRIVATE_KEY":      c.VAPIDPrivateKey,
		"VAPID_PUBLIC_KEY":       c.VAPIDPublicKey,
	} {
		if v == "" {
			missing = append(missing, name)
		}
	}
	if len(missing) > 0 {
		return Config{}, fmt.Errorf("variáveis de ambiente faltando: %s", strings.Join(missing, ", "))
	}
	return c, nil
}

// Passwords mapeia alias → senha.
func (c Config) Passwords() map[string]string {
	return map[string]string{"user-a": c.UserAPass, "user-b": c.UserBPass}
}

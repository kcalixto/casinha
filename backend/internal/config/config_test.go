package config

import "testing"

func setAll(t *testing.T) {
	t.Setenv("STAGE", "dev")
	t.Setenv("USERS_TABLE_NAME", "casinha-tb-users-dev")
	t.Setenv("TASKS_TABLE_NAME", "casinha-tb-tasks-dev")
	t.Setenv("OCCURRENCES_TABLE_NAME", "casinha-tb-occurrences-dev")
	t.Setenv("CATEGORIES_TABLE_NAME", "casinha-tb-categories-dev")
	t.Setenv("USER_A_PASS", "a")
	t.Setenv("USER_B_PASS", "b")
	t.Setenv("JWT_SECRET", "s")
	t.Setenv("SITE_CDN_DOMAIN", "d1.cloudfront.net")
	t.Setenv("PUSH_TABLE_NAME", "casinha-tb-push-dev")
	t.Setenv("VAPID_PRIVATE_KEY", "priv")
	t.Setenv("VAPID_PUBLIC_KEY", "pub")
}

func TestLoad(t *testing.T) {
	setAll(t)
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if c.TasksTable != "casinha-tb-tasks-dev" || c.OccurrencesTable != "casinha-tb-occurrences-dev" || c.CategoriesTable != "casinha-tb-categories-dev" {
		t.Fatalf("tabelas = %q %q", c.TasksTable, c.OccurrencesTable)
	}
	if c.UsersTable != "casinha-tb-users-dev" || c.UserAPass != "a" || c.UserBPass != "b" ||
		c.JWTSecret != "s" || c.SiteCdnDomain != "d1.cloudfront.net" || c.Stage != "dev" {
		t.Fatalf("config = %+v", c)
	}
	if c.PushTable != "casinha-tb-push-dev" || c.VAPIDPrivateKey != "priv" || c.VAPIDPublicKey != "pub" {
		t.Fatalf("push = %q %q %q", c.PushTable, c.VAPIDPrivateKey, c.VAPIDPublicKey)
	}
	if got := c.Passwords(); got["user-a"] != "a" || got["user-b"] != "b" || len(got) != 2 {
		t.Fatalf("passwords = %v", got)
	}
}

func TestLoadMissingRequired(t *testing.T) {
	for _, name := range []string{"USERS_TABLE_NAME", "TASKS_TABLE_NAME", "OCCURRENCES_TABLE_NAME", "CATEGORIES_TABLE_NAME", "USER_A_PASS", "USER_B_PASS", "JWT_SECRET", "PUSH_TABLE_NAME", "VAPID_PRIVATE_KEY", "VAPID_PUBLIC_KEY"} {
		t.Run(name, func(t *testing.T) {
			setAll(t)
			t.Setenv(name, "")
			if _, err := Load(); err == nil {
				t.Fatalf("faltando %s deveria dar erro", name)
			}
		})
	}
}

func TestLoadCdnDomainOptional(t *testing.T) {
	setAll(t)
	t.Setenv("SITE_CDN_DOMAIN", "")
	if _, err := Load(); err != nil {
		t.Fatal(err)
	}
}

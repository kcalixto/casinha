package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

func newTestAuth() *Auth {
	return New(Config{
		Passwords: map[string]string{"user-a": "senha-a", "user-b": "senha-b"},
		Secret:    []byte("segredo-de-teste"),
	})
}

func TestMatchPassword(t *testing.T) {
	a := newTestAuth()
	cases := []struct {
		pw    string
		alias string
		ok    bool
	}{
		{"senha-a", "user-a", true},
		{"senha-b", "user-b", true},
		{"errada", "", false},
		{"", "", false},
		{"senha-a ", "", false},
	}
	for _, c := range cases {
		alias, ok := a.MatchPassword(c.pw)
		if alias != c.alias || ok != c.ok {
			t.Errorf("MatchPassword(%q) = (%q, %v), quer (%q, %v)", c.pw, alias, ok, c.alias, c.ok)
		}
	}
}

func TestMatchPasswordIgnoresEmptyConfiguredPassword(t *testing.T) {
	a := New(Config{Passwords: map[string]string{"user-a": ""}, Secret: []byte("x")})
	if alias, ok := a.MatchPassword(""); ok {
		t.Fatalf("senha vazia configurada não pode casar, casou com %q", alias)
	}
}

func TestIssueAndParse(t *testing.T) {
	a := newTestAuth()
	token, err := a.Issue("user-b")
	if err != nil {
		t.Fatal(err)
	}
	alias, err := a.Parse(token)
	if err != nil {
		t.Fatal(err)
	}
	if alias != "user-b" {
		t.Fatalf("alias = %q, quer user-b", alias)
	}
}

func TestParseRejectsWrongSignature(t *testing.T) {
	other := New(Config{Secret: []byte("outro-segredo")})
	token, _ := other.Issue("user-a")
	if _, err := newTestAuth().Parse(token); err == nil {
		t.Fatal("token de outro segredo deveria ser rejeitado")
	}
}

func TestParseRejectsExpired(t *testing.T) {
	a := newTestAuth()
	a.now = func() time.Time { return time.Now().Add(-TokenTTL - time.Hour) }
	token, _ := a.Issue("user-a")
	if _, err := newTestAuth().Parse(token); err == nil {
		t.Fatal("token expirado deveria ser rejeitado")
	}
}

func TestParseRejectsOtherAlgorithm(t *testing.T) {
	token, _ := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{"sub": "user-a"}).
		SignedString(jwt.UnsafeAllowNoneSignatureType)
	if _, err := newTestAuth().Parse(token); err == nil {
		t.Fatal("alg none deveria ser rejeitado")
	}
}

func TestParseRejectsUnknownAlias(t *testing.T) {
	a := newTestAuth()
	token, _ := a.Issue("user-z")
	if _, err := a.Parse(token); err == nil {
		t.Fatal("alias desconhecido deveria ser rejeitado")
	}
}

func TestMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	a := newTestAuth()
	r := gin.New()
	r.GET("/x", a.Middleware(), func(c *gin.Context) { c.String(200, Alias(c)) })

	good, _ := a.Issue("user-a")
	cases := []struct {
		name   string
		header string
		status int
		body   string
	}{
		{"sem header", "", 401, ""},
		{"sem Bearer", good, 401, ""},
		{"token inválido", "Bearer lixo", 401, ""},
		{"ok", "Bearer " + good, 200, "user-a"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/x", nil)
			if c.header != "" {
				req.Header.Set("Authorization", c.header)
			}
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != c.status {
				t.Fatalf("status = %d, quer %d", w.Code, c.status)
			}
			if c.body != "" && w.Body.String() != c.body {
				t.Fatalf("body = %q, quer %q", w.Body.String(), c.body)
			}
		})
	}
}

func TestAliases(t *testing.T) {
	got := newTestAuth().Aliases()
	if len(got) != 2 || got[0] != "user-a" || got[1] != "user-b" {
		t.Fatalf("Aliases = %v", got)
	}
}

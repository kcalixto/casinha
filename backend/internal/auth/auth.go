// Package auth cuida do login por senha e do JWT. Todo o contexto de
// autenticação usa só o alias (user-a, user-b).
package auth

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// TokenTTL é longo de propósito: PWA de casal, sem logout frequente.
const TokenTTL = 90 * 24 * time.Hour

const aliasKey = "alias"

type Config struct {
	// Passwords mapeia alias → senha (vindas do SSM em deploy-time).
	Passwords map[string]string
	Secret    []byte
}

type Auth struct {
	passwords map[string]string
	secret    []byte
	now       func() time.Time
}

func New(cfg Config) *Auth {
	return &Auth{passwords: cfg.Passwords, secret: cfg.Secret, now: time.Now}
}

// Aliases devolve os aliases configurados, em ordem.
func (a *Auth) Aliases() []string {
	out := make([]string, 0, len(a.passwords))
	for alias := range a.passwords {
		out = append(out, alias)
	}
	slices.Sort(out)
	return out
}

// MatchPassword devolve o alias cuja senha bate. Compara com todas as senhas
// em tempo constante; senha vazia nunca casa.
func (a *Auth) MatchPassword(pw string) (string, bool) {
	if pw == "" {
		return "", false
	}
	match := ""
	for alias, want := range a.passwords {
		if want == "" {
			continue
		}
		if subtle.ConstantTimeCompare([]byte(pw), []byte(want)) == 1 {
			match = alias
		}
	}
	return match, match != ""
}

func (a *Auth) Issue(alias string) (string, error) {
	now := a.now()
	claims := jwt.RegisteredClaims{
		Subject:   alias,
		IssuedAt:  jwt.NewNumericDate(now),
		ExpiresAt: jwt.NewNumericDate(now.Add(TokenTTL)),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(a.secret)
}

var ErrInvalidToken = errors.New("token inválido")

// Parse valida assinatura (só HS256), expiração e se o alias existe.
func (a *Auth) Parse(token string) (string, error) {
	claims := &jwt.RegisteredClaims{}
	_, err := jwt.ParseWithClaims(token, claims, func(*jwt.Token) (any, error) {
		return a.secret, nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithExpirationRequired())
	if err != nil {
		return "", ErrInvalidToken
	}
	if _, known := a.passwords[claims.Subject]; !known {
		return "", ErrInvalidToken
	}
	return claims.Subject, nil
}

// Middleware exige "Authorization: Bearer <jwt>" e põe o alias no contexto.
func (a *Auth) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		token, ok := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
		if !ok {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "não autenticado"})
			return
		}
		alias, err := a.Parse(token)
		if err != nil {
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "não autenticado"})
			return
		}
		c.Set(aliasKey, alias)
		c.Next()
	}
}

// Alias lê o alias que o Middleware colocou no contexto.
func Alias(c *gin.Context) string {
	return c.GetString(aliasKey)
}

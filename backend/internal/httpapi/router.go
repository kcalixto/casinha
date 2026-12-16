// Package httpapi monta o router gin usado tanto pela Lambda quanto pelo
// servidor local.
package httpapi

import (
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/users"
)

type Deps struct {
	Auth  *auth.Auth
	Users users.Repository
	// SiteCdnDomain é o domínio do CloudFront (sem esquema): entra no CORS.
	SiteCdnDomain string
}

func NewRouter(d Deps) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())
	r.Use(cors.New(cors.Config{
		AllowOriginFunc: allowOrigin(d.SiteCdnDomain),
		AllowMethods:    []string{"GET", "POST", "PUT", "PATCH", "DELETE"},
		AllowHeaders:    []string{"Authorization", "Content-Type"},
		MaxAge:          12 * time.Hour,
	}))

	h := handlers{d}
	r.GET("/health", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"ok": true}) })
	r.POST("/auth/login", h.login)

	authed := r.Group("/", d.Auth.Middleware())
	authed.GET("/me", h.me)
	return r
}

// allowOrigin libera só https://<domínio do CloudFront> e localhost (dev).
func allowOrigin(cdnDomain string) func(string) bool {
	return func(origin string) bool {
		u, err := url.Parse(origin)
		if err != nil {
			return false
		}
		if u.Scheme == "http" && u.Hostname() == "localhost" {
			return true
		}
		return cdnDomain != "" && u.Scheme == "https" && u.Host == cdnDomain
	}
}

type handlers struct{ Deps }

type loginRequest struct {
	Password string `json:"password" binding:"required"`
}

func (h handlers) login(c *gin.Context) {
	var req loginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "informe a senha"})
		return
	}
	alias, ok := h.Auth.MatchPassword(req.Password)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "senha incorreta"})
		return
	}
	user, err := h.Users.Get(c.Request.Context(), alias)
	if err != nil {
		slog.Error("login: usuário sem registro na tabela", "alias", alias, "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	token, err := h.Auth.Issue(alias)
	if err != nil {
		slog.Error("login: falha ao assinar token", "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"token": token, "user": user})
}

func (h handlers) me(c *gin.Context) {
	alias := auth.Alias(c)
	user, err := h.Users.Get(c.Request.Context(), alias)
	if err != nil {
		slog.Error("me: usuário sem registro na tabela", "alias", alias, "err", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "erro interno"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": user})
}

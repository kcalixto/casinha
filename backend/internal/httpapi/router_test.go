package httpapi

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/kcalixto/casinha/backend/internal/auth"
	"github.com/kcalixto/casinha/backend/internal/users"
)

var (
	userA = users.User{ID: "user-a", Name: "UserA", Color: "#3B6FB6", ColorBg: "#E3ECF8"}
	userB = users.User{ID: "user-b", Name: "UserB", Color: "#B4492A", ColorBg: "#FBE6DE"}
)

func newTestRouter() (http.Handler, *auth.Auth) {
	a := auth.New(auth.Config{
		Passwords: map[string]string{"user-a": "senha-a", "user-b": "senha-b"},
		Secret:    []byte("segredo"),
	})
	return NewRouter(Deps{
		Auth:          a,
		Users:         users.NewMemoryRepository(userA, userB),
		SiteCdnDomain: "d123.cloudfront.net",
	}), a
}

func do(h http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

func TestHealth(t *testing.T) {
	h, _ := newTestRouter()
	if w := do(h, "GET", "/health", "", nil); w.Code != 200 {
		t.Fatalf("status = %d", w.Code)
	}
}

type loginResponse struct {
	Token string     `json:"token"`
	User  users.User `json:"user"`
}

func TestLoginOK(t *testing.T) {
	h, a := newTestRouter()
	for pw, want := range map[string]users.User{"senha-a": userA, "senha-b": userB} {
		w := do(h, "POST", "/auth/login", `{"password":"`+pw+`"}`, nil)
		if w.Code != 200 {
			t.Fatalf("status = %d, body %s", w.Code, w.Body)
		}
		var got loginResponse
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatal(err)
		}
		if got.User != want {
			t.Fatalf("user = %+v, quer %+v", got.User, want)
		}
		alias, err := a.Parse(got.Token)
		if err != nil || alias != want.ID {
			t.Fatalf("token alias = %q, err %v", alias, err)
		}
	}
}

func TestLoginWrongPassword(t *testing.T) {
	h, _ := newTestRouter()
	w := do(h, "POST", "/auth/login", `{"password":"errada"}`, nil)
	if w.Code != 401 {
		t.Fatalf("status = %d", w.Code)
	}
	if strings.Contains(w.Body.String(), "token") {
		t.Fatalf("não pode devolver token: %s", w.Body)
	}
}

func TestLoginBadBody(t *testing.T) {
	h, _ := newTestRouter()
	for _, body := range []string{"", "lixo", `{"password":""}`, `{}`} {
		if w := do(h, "POST", "/auth/login", body, nil); w.Code != 400 {
			t.Errorf("body %q: status = %d, quer 400", body, w.Code)
		}
	}
}

func TestLoginUserMissingInTable(t *testing.T) {
	a := auth.New(auth.Config{Passwords: map[string]string{"user-a": "senha-a"}, Secret: []byte("s")})
	h := NewRouter(Deps{Auth: a, Users: users.NewMemoryRepository()})
	if w := do(h, "POST", "/auth/login", `{"password":"senha-a"}`, nil); w.Code != 500 {
		t.Fatalf("status = %d, quer 500", w.Code)
	}
}

func TestMe(t *testing.T) {
	h, a := newTestRouter()
	if w := do(h, "GET", "/me", "", nil); w.Code != 401 {
		t.Fatalf("sem token: status = %d", w.Code)
	}
	token, _ := a.Issue("user-b")
	w := do(h, "GET", "/me", "", map[string]string{"Authorization": "Bearer " + token})
	if w.Code != 200 {
		t.Fatalf("status = %d", w.Code)
	}
	var got struct {
		User users.User `json:"user"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &got)
	if got.User != userB {
		t.Fatalf("user = %+v", got.User)
	}
}

func TestCORS(t *testing.T) {
	h, _ := newTestRouter()
	preflight := func(origin string) *httptest.ResponseRecorder {
		return do(h, "OPTIONS", "/auth/login", "", map[string]string{
			"Origin":                        origin,
			"Access-Control-Request-Method": "POST",
		})
	}
	for _, origin := range []string{"https://d123.cloudfront.net", "http://localhost:5173"} {
		if got := preflight(origin).Header().Get("Access-Control-Allow-Origin"); got != origin {
			t.Errorf("origem %s: Allow-Origin = %q", origin, got)
		}
	}
	for _, origin := range []string{"https://evil.example", "http://d123.cloudfront.net", "https://x.d123.cloudfront.net"} {
		if got := preflight(origin).Header().Get("Access-Control-Allow-Origin"); got != "" {
			t.Errorf("origem %s deveria ser negada, Allow-Origin = %q", origin, got)
		}
	}
}

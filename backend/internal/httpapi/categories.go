package httpapi

import (
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/kcalixto/casinha/backend/internal/categories"
)

func categoryNotFound(c *gin.Context) {
	c.JSON(http.StatusNotFound, gin.H{"error": "categoria não encontrada"})
}

func (h handlers) listCategories(c *gin.Context) {
	list, err := h.Categories.List(c.Request.Context())
	if err != nil {
		internalError(c, "listar categorias", err)
		return
	}
	if list == nil {
		list = []categories.Category{}
	}
	c.JSON(http.StatusOK, gin.H{"categories": list})
}

// bindCategory lê e valida o corpo; selfID é a categoria em edição.
func (h handlers) bindCategory(c *gin.Context, selfID string) (categories.Input, bool) {
	var in categories.Input
	if err := c.ShouldBindJSON(&in); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "corpo inválido"})
		return in, false
	}
	existing, err := h.Categories.List(c.Request.Context())
	if err != nil {
		internalError(c, "listar categorias", err)
		return in, false
	}
	if err := in.Validate(existing, selfID); err != nil {
		var ve *categories.ValidationError
		if errors.As(err, &ve) {
			c.JSON(http.StatusBadRequest, gin.H{"error": ve.Code, "fields": ve.Fields})
			return in, false
		}
		internalError(c, "validar categoria", err)
		return in, false
	}
	return in, true
}

func (h handlers) createCategory(c *gin.Context) {
	in, ok := h.bindCategory(c, "")
	if !ok {
		return
	}
	ts := h.nowSP().Format(time.RFC3339)
	cat := categories.Category{ID: h.NewID(), Input: in, CreatedAt: ts, UpdatedAt: ts}
	if err := h.Categories.Create(c.Request.Context(), cat); err != nil {
		internalError(c, "criar categoria", err)
		return
	}
	c.JSON(http.StatusCreated, gin.H{"category": cat})
}

// getCategory devolve a categoria e quanto a usa (tarefas, inclusive
// excluídas, e imprevistas): com in_use > 0 ela não pode ser excluída.
func (h handlers) getCategory(c *gin.Context) {
	ctx := c.Request.Context()
	cat, err := h.Categories.Get(ctx, c.Param("id"))
	if errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	}
	if err != nil {
		internalError(c, "ler categoria", err)
		return
	}
	n, err := h.service().CategoryUsage(ctx, cat.ID)
	if err != nil {
		internalError(c, "contar uso da categoria", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"category": cat, "in_use": n})
}

func (h handlers) updateCategory(c *gin.Context) {
	ctx := c.Request.Context()
	cat, err := h.Categories.Get(ctx, c.Param("id"))
	if errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	}
	if err != nil {
		internalError(c, "ler categoria", err)
		return
	}
	in, ok := h.bindCategory(c, cat.ID)
	if !ok {
		return
	}
	cat.Input = in
	cat.UpdatedAt = h.nowSP().Format(time.RFC3339)
	err = h.Categories.Update(ctx, cat)
	if errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	}
	if err != nil {
		internalError(c, "editar categoria", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"category": cat})
}

// moveCategory passa tudo o que usa a categoria para outra (antes de excluir).
func (h handlers) moveCategory(c *gin.Context) {
	ctx := c.Request.Context()
	from := c.Param("id")
	if _, err := h.Categories.Get(ctx, from); errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	} else if err != nil {
		internalError(c, "ler categoria", err)
		return
	}
	var body struct {
		To string `json:"to"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "corpo inválido"})
		return
	}
	if body.To == "" || body.To == from {
		c.JSON(http.StatusBadRequest, gin.H{"error": "escolha outra categoria"})
		return
	}
	if _, err := h.Categories.Get(ctx, body.To); errors.Is(err, categories.ErrNotFound) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "escolha outra categoria"})
		return
	} else if err != nil {
		internalError(c, "ler categoria", err)
		return
	}
	n, err := h.service().MoveCategory(ctx, from, body.To)
	if err != nil {
		internalError(c, "mover categoria", err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"moved": n})
}

func (h handlers) deleteCategory(c *gin.Context) {
	ctx := c.Request.Context()
	id := c.Param("id")
	if _, err := h.Categories.Get(ctx, id); errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	} else if err != nil {
		internalError(c, "ler categoria", err)
		return
	}
	n, err := h.service().CategoryUsage(ctx, id)
	if err != nil {
		internalError(c, "contar uso da categoria", err)
		return
	}
	if n > 0 {
		c.JSON(http.StatusConflict, gin.H{"error": "Mova as tarefas antes de excluir."})
		return
	}
	err = h.Categories.Delete(ctx, id)
	if errors.Is(err, categories.ErrNotFound) {
		categoryNotFound(c)
		return
	}
	if err != nil {
		internalError(c, "excluir categoria", err)
		return
	}
	c.Status(http.StatusNoContent)
}

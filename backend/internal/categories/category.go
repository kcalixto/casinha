// Package categories guarda as categorias das tarefas (nome, cor e ícone).
package categories

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	MaxName = 30

	// Códigos do erro 400 quando ícone ou cor estão fora da lista.
	CodeInvalidIcon  = "invalid_icon"
	CodeInvalidColor = "invalid_color"
	CodeInvalid      = "dados inválidos"
)

// Input são os campos editáveis de uma categoria.
type Input struct {
	Name  string `json:"name" dynamodbav:"name"`
	Color string `json:"color" dynamodbav:"color"`
	Icon  string `json:"icon" dynamodbav:"icon"`
}

type Category struct {
	ID string `json:"id" dynamodbav:"id"`
	Input
	CreatedAt string `json:"created_at" dynamodbav:"created_at"`
	UpdatedAt string `json:"updated_at" dynamodbav:"updated_at"`
}

// ValidationError leva o código para o campo "error" do 400 e a mensagem de
// cada campo para a tela.
type ValidationError struct {
	Code   string
	Fields map[string]string
}

func (e *ValidationError) Error() string {
	return fmt.Sprintf("%s: %v", e.Code, e.Fields)
}

// Validate apara o nome e confere as regras. existing são as categorias
// cadastradas; selfID é a que está sendo editada ("" ao criar).
func (in *Input) Validate(existing []Category, selfID string) error {
	fields := map[string]string{}
	in.Name = strings.TrimSpace(in.Name)
	switch n := utf8.RuneCountInString(in.Name); {
	case n == 0:
		fields["name"] = "Dê um nome à categoria."
	case n > MaxName:
		fields["name"] = fmt.Sprintf("Use até %d caracteres.", MaxName)
	default:
		for _, c := range existing {
			if c.ID != selfID && Fold(c.Name) == Fold(in.Name) {
				fields["name"] = "Já existe uma categoria com esse nome."
				break
			}
		}
	}
	code := CodeInvalid
	if !ValidColor(in.Color) {
		fields["color"] = "Escolha uma cor da lista."
		code = CodeInvalidColor
	}
	if !ValidIcon(in.Icon) {
		fields["icon"] = "Escolha um ícone da lista."
		code = CodeInvalidIcon
	}
	if len(fields) == 0 {
		return nil
	}
	return &ValidationError{Code: code, Fields: fields}
}

var accents = strings.NewReplacer(
	"á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a",
	"é", "e", "ê", "e", "è", "e", "ë", "e",
	"í", "i", "ì", "i", "î", "i", "ï", "i",
	"ó", "o", "ò", "o", "ô", "o", "õ", "o", "ö", "o",
	"ú", "u", "ù", "u", "û", "u", "ü", "u",
	"ç", "c", "ñ", "n",
)

// Fold tira caixa e acento, para comparar e ordenar nomes.
func Fold(s string) string { return accents.Replace(strings.ToLower(strings.TrimSpace(s))) }

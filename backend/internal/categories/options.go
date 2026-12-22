package categories

import (
	_ "embed"
	"encoding/json"
	"slices"
)

// options.json é a lista fechada de cores e ícones (nomes do Lucide em
// kebab-case). O front importa o mesmo arquivo: uma lista só.
//
//go:embed options.json
var optionsJSON []byte

type options struct {
	Colors []string `json:"colors"`
	Icons  []string `json:"icons"`
}

var opts = parseOptions(optionsJSON)

// parseOptions entra em pânico com JSON inválido ou lista vazia: é erro de
// build, não de uso.
func parseOptions(b []byte) options {
	var o options
	if err := json.Unmarshal(b, &o); err != nil {
		panic("categories/options.json inválido: " + err.Error())
	}
	if len(o.Colors) == 0 || len(o.Icons) == 0 {
		panic("categories/options.json sem cores ou sem ícones")
	}
	return o
}

// Colors devolve as cores aceitas, na ordem do arquivo.
func Colors() []string { return slices.Clone(opts.Colors) }

// Icons devolve os ícones aceitos, na ordem do arquivo.
func Icons() []string { return slices.Clone(opts.Icons) }

func ValidIcon(name string) bool { return slices.Contains(opts.Icons, name) }

func ValidColor(hex string) bool { return slices.Contains(opts.Colors, hex) }

// Servidor local na porta 8080 com o mesmo router da Lambda.
// Lê backend/.env (veja .env.example) e usa as credenciais AWS da máquina.
package main

import (
	"bufio"
	"context"
	"log"
	"os"
	"strings"

	"github.com/kcalixto/casinha/backend/internal/app"
)

func main() {
	loadDotEnv(".env")
	router, err := app.Build(context.Background())
	if err != nil {
		log.Fatal(err)
	}
	log.Println("casinha api em http://localhost:8080")
	log.Fatal(router.Run(":8080"))
}

// loadDotEnv lê KEY=VALUE sem sobrescrever o que já está no ambiente.
func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		if _, set := os.LookupEnv(k); !set {
			os.Setenv(k, v)
		}
	}
}

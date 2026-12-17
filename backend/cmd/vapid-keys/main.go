// Command vapid-keys gera um par de chaves VAPID para o web push e imprime
// a privada na primeira linha e a pública na segunda. Use pelo
// scripts/create-vapid-keys.sh, que grava direto no SSM sem mostrar a privada.
package main

import (
	"fmt"
	"os"

	"github.com/SherClockHolmes/webpush-go"
)

func main() {
	priv, pub, err := webpush.GenerateVAPIDKeys()
	if err != nil {
		fmt.Fprintln(os.Stderr, "gerar chaves VAPID:", err)
		os.Exit(1)
	}
	fmt.Println(priv)
	fmt.Println(pub)
}

#!/usr/bin/env bash
# Gera o par de chaves VAPID do stage e grava no SSM sem mostrar a privada:
#   /casinha/<stage>/vapid-private-key  (SecureString)
#   /casinha/<stage>/vapid-public-key   (String)
# Recusa sobrescrever chaves que já existem: trocar invalida todas as
# inscrições de push do stage (cada aparelho precisa ativar os avisos de novo).
#   ./scripts/create-vapid-keys.sh dev
#   ./scripts/create-vapid-keys.sh prd --force   # rotação
set -euo pipefail

STAGE="${1:?uso: $0 <dev|prd> [--force]}"
case "$STAGE" in dev | prd) ;; *) echo "stage inválido: $STAGE (use dev ou prd)" >&2; exit 1 ;; esac
FORCE="${2:-}"
PREFIX="/casinha/$STAGE"
REGION=sa-east-1
cd "$(dirname "$0")/.."

existing="$(aws ssm describe-parameters --region "$REGION" \
  --parameter-filters "Key=Name,Values=$PREFIX/vapid-private-key,$PREFIX/vapid-public-key" \
  --query 'length(Parameters)' --output text)"
if [ "$existing" != "0" ] && [ "$FORCE" != "--force" ]; then
  echo "as chaves VAPID de $STAGE já existem; para trocar (invalida as inscrições), rode com --force" >&2
  exit 1
fi

# o par fica só em variáveis do processo: não vai para argumentos nem para a tela
{ read -r PRIV; read -r PUB; } < <(go run ./cmd/vapid-keys)

# O valor vai num arquivo temporário (só o dono lê, apagado ao sair), fora da
# linha de comando. A AWS CLI v2 não lê --cli-input-json de file:///dev/stdin
# quando ele é um pipe ("Invalid JSON received").
umask 077
INPUT="$(mktemp)"
trap 'rm -f "$INPUT"' EXIT
put() { # nome tipo valor
  printf '{"Name":"%s","Type":"%s","Value":"%s","Overwrite":true}' "$1" "$2" "$3" >"$INPUT"
  aws ssm put-parameter --region "$REGION" --cli-input-json "file://$INPUT" >/dev/null
  : >"$INPUT"
}
put "$PREFIX/vapid-private-key" SecureString "$PRIV"
put "$PREFIX/vapid-public-key" String "$PUB"
unset PRIV
echo "chaves VAPID gravadas em $PREFIX/vapid-private-key e $PREFIX/vapid-public-key"
echo "chave pública (pode ir para frontend/.env.development.local como VITE_VAPID_PUBLIC_KEY):"
echo "$PUB"

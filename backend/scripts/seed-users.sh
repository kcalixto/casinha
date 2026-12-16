#!/usr/bin/env bash
# Cria os dois usuários na tabela do stage (só se ainda não existirem).
# Nome e cor são dados: para trocar depois, use update-item ou o console.
#   ./scripts/seed-users.sh dev
set -euo pipefail

STAGE="${1:?uso: $0 <dev|prd>}"
TABLE="casinha-tb-users-$STAGE"
ERR="$(mktemp)"
trap 'rm -f "$ERR"' EXIT

put() {
  local id="$1" name="$2" color="$3" color_bg="$4"
  if aws dynamodb put-item --region sa-east-1 --table-name "$TABLE" \
    --condition-expression 'attribute_not_exists(id)' \
    --item "{\"id\":{\"S\":\"$id\"},\"name\":{\"S\":\"$name\"},\"color\":{\"S\":\"$color\"},\"color_bg\":{\"S\":\"$color_bg\"}}" \
    2>"$ERR"; then
    echo "$id criado em $TABLE"
  elif grep -q ConditionalCheckFailed "$ERR"; then
    echo "$id já existe em $TABLE (mantido)"
  else
    cat "$ERR" >&2
    exit 1
  fi
}

put user-a UserA '#3B6FB6' '#E3ECF8'
put user-b UserB '#B4492A' '#FBE6DE'

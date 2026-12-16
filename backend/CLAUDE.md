# backend: como mexer aqui

Go + gin numa única Lambda (`provided.al2023`, arm64) atrás de um HTTP API. As **regras de negócio** estão no `CLAUDE.md` da raiz e em `docs/mvp.md`; aqui só o que é deste pacote.

## Comandos

```sh
go vet ./... && go test ./...
go run ./cmd/local        # :8080, lê backend/.env (copie de .env.example), usa a tabela de dev e as credenciais AWS da máquina
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -tags lambda.norpc -ldflags="-s -w" -o bootstrap ./cmd/lambda
npx serverless@3 deploy --stage dev   # precisa do bootstrap compilado e dos parâmetros SSM
./scripts/seed-users.sh dev           # cria user-a e user-b na tabela (idempotente)
```

## Mapa

- `cmd/lambda`: handler (ginadapter V2). `cmd/local`: o mesmo router em `:8080`.
- `internal/app`: liga config + AWS + router. Única peça sem teste (só wiring).
- `internal/config`: variáveis de ambiente; falta de obrigatória = erro na partida.
- `internal/auth`: senha → alias (tempo constante), JWT HS256 com `sub` = alias, middleware que põe o alias no contexto (`auth.Alias(c)`).
- `internal/users`: tabela de usuários (`id`, `name`, `color`, `color_bg`). `MemoryRepository` é o fake dos testes.
- `internal/httpapi`: rotas e CORS.

## Armadilhas

- **Rota nova que precisa de login vai no grupo `authed`** de `internal/httpapi/router.go`. Registrada direto no `r`, fica aberta.
- **Segredos são resolvidos em deploy-time** (`${ssm:...}` no `serverless.yml`): trocar uma senha no SSM só vale após redeploy. Parâmetro inexistente quebra o deploy inteiro, por isso os `/casinha/vapid-*` só entram no YAML junto da feature de push.
- **`Parse` recusa alias que não está nas senhas configuradas**: token emitido para um alias removido deixa de valer.
- **CORS**: só `https://<SITE_CDN_DOMAIN>` (exato, sem subdomínio) e `http://localhost:*`. Não é controle de acesso; curl passa.
- **Bucket do site com OAC**: chave inexistente devolve 403, não 404; por isso o fallback SPA trata os dois.
- **Tabelas com `DeletionPolicy: Retain`**: remover o stack não apaga dados; recriar com o mesmo nome falha até apagar a tabela à mão.
- IAM da Lambda é mínima (`GetItem` em users). Tabela ou ação nova exige statement novo.

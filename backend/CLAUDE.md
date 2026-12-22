# backend: como mexer aqui

Go + gin numa única Lambda (`provided.al2023`, arm64) atrás de um HTTP API. As **regras de negócio** estão no `CLAUDE.md` da raiz e em `docs/mvp.md`; aqui só o que é deste pacote.

## Comandos

```sh
go vet ./... && go test ./...
go run ./cmd/local        # :8080, lê backend/.env (copie de .env.example), usa a tabela de dev e as credenciais AWS da máquina
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -tags lambda.norpc -ldflags="-s -w" -o bootstrap ./cmd/lambda
npx serverless@3 deploy --stage dev   # precisa do bootstrap compilado e dos parâmetros SSM
./scripts/seed-users.sh dev           # cria user-a e user-b na tabela (idempotente)
./scripts/create-vapid-keys.sh dev    # gera e grava no SSM o par VAPID do stage (recusa sobrescrever sem --force)
```

## Mapa

- `cmd/lambda`: handler (ginadapter V2). `cmd/local`: o mesmo router em `:8080`.
- `internal/app`: liga config + AWS + router. Única peça sem teste (só wiring).
- `internal/config`: variáveis de ambiente; falta de obrigatória = erro na partida.
- `internal/auth`: senha → alias (tempo constante), JWT HS256 com `sub` = alias, middleware que põe o alias no contexto (`auth.Alias(c)`).
- `internal/categories`: categorias das tarefas. `options.json` (embutido; JSON inválido = panic na partida) com as cores e ícones aceitos, `Input.Validate` (`ValidationError` com `Code` = `invalid_icon`/`invalid_color`/`dados inválidos` e `Fields`) e `Repository` (DynamoDB + `MemoryRepository`).
- `internal/users`: tabela de usuários (`id`, `name`, `color`, `color_bg`). `MemoryRepository` é o fake dos testes.
- `internal/tasks`: cadastro de tarefas. `Input.Validate` (regras por campo, devolve `FieldErrors`) e `Repository` (DynamoDB + `MemoryRepository`, que tem `Raw` para ver item excluído).
- `internal/occurrences`: ciclo das ocorrências. `schedule.go` (tipo `Date` civil, `Dates`, `FirstOnOrAfter`, `AddInterval`), `service.go` (`Today`, `Complete`, `Skip`, `Delegate`, `AdjustDuration`, `Undo`), `category.go` (`CategoryUsage`, `MoveCategory`), `unplanned.go` (tarefa imprevista: `CreateUnplanned`, desvios do Undo/ajuste), `history.go` (`HistoryFilter`), `hours.go` e `store.go`/`dynamo.go` (`Store`: DynamoDB + `MemoryStore`).
- `internal/push`: inscrições de web push (`Repository`: DynamoDB + `MemoryRepository`), `Notifier.TaskCreated` (avisa só quem não cadastrou) e `WebPushSender` (lib `webpush-go`, VAPID). `cmd/vapid-keys` gera o par para o script.
- `internal/httpapi`: rotas e CORS. `tasks.go` tem `/users` e o CRUD de `/tasks`; `occurrences.go` tem `GET /today`, `GET /history?by=|unplanned=1&cursor=`, `GET /hours?from=&to=` (até 31 dias), `POST /occurrences/:taskId/:due/{complete,skip,delegate,undo}` e `PATCH /occurrences/:taskId/:due` e `POST /unplanned`; `categories.go` tem o CRUD de `/categories`, `GET /categories/:id` (com `in_use`) e `POST /categories/:id/move`; `push.go` tem `POST`/`DELETE /push/subscriptions` e o aviso do `POST /tasks`. `Deps.Now`/`Deps.NewID` são injetáveis nos testes.

## Armadilhas

- **Rota nova que precisa de login vai no grupo `authed`** de `internal/httpapi/router.go`. Registrada direto no `r`, fica aberta.
- **Segredos são resolvidos em deploy-time** (`${ssm:...}` no `serverless.yml`): trocar uma senha no SSM só vale após redeploy. Parâmetro inexistente quebra o deploy inteiro: os `/casinha/{stage}/vapid-*` precisam existir (rode `scripts/create-vapid-keys.sh <stage>`) antes do primeiro deploy do stage.
- **`Parse` recusa alias que não está nas senhas configuradas**: token emitido para um alias removido deixa de valer.
- **CORS**: só `https://<SITE_CDN_DOMAIN>` (exato, sem subdomínio) e `http://localhost:*`. Não é controle de acesso; curl passa.
- **Bucket do site com OAC**: chave inexistente devolve 403, não 404; por isso o fallback SPA trata os dois.
- **Tabelas com `DeletionPolicy: Retain`**: remover o stack não apaga dados; recriar com o mesmo nome falha até apagar a tabela à mão.
- **Exclusão de tarefa é virtual** (`deleted_at` RFC3339). O `Repository` já esconde excluídas em `List`/`Get` e recusa `Update`/`SoftDelete` nelas; **toda leitura nova de tarefas** precisa ignorar `deleted_at` também (histórico e horas leem ocorrências e, de propósito, mantêm as feitas de tarefa excluída); `Today` parte de `Tasks.List`, que já filtra. Na tabela de tarefas não existe `DeleteItem` na IAM.
- **Pendente não tem registro.** Pela data prevista, pendentes = datas da série depois de `settled_through` até hoje sem registro resolvido; a partir da conclusão, só `next_due`. Tarefa sem esses campos (anterior à feature) assume `start_date − 1` e `start_date`.
- **Toda ação grava tarefa + ocorrência numa transação** com condição de `version` (`tasks.VersionCondition`; item sem `version` conta como 0). O `PUT /tasks/:id` também confere e soma `version` (409 em conflito). Escrita nova na tarefa precisa somar `version`, senão uma ação concorrente sobrescreve.
- **Desfazer vale para qualquer resolução.** A de `last_resolved` restaura o `prev` inteiro (vez, `next_due`), com `settled_through = min(prev, atual)` para não esconder uma antiga já reaberta. Uma mais antiga só reabre aquela data: volta pendente se é da regra atual (pela data prevista), senão só some. Mudar a regra zera `last_resolved`.
- **`rule_start` ancora a série** (vazio = `start_date`); o `PUT` grava hoje quando a regra muda. Sem ele, reabrir uma data antiga traria de volta as atrasadas da regra anterior.
- **Tarefa imprevista não tem tarefa** (`task_id = unplanned:<uuid>`): grava sozinha (`PutUnplanned`/`DeleteUnplanned`, `PutItem`/`DeleteItem` com condição), sem transação nem `version`. `Undo` e `AdjustDuration` desviam por `IsUnplanned` antes de ler a tarefa; `Complete`/`Skip`/`Delegate` dão 404 naturalmente (a tarefa não existe). O `Today` a inclui pelas resolvidas do dia; `resolved_at` é a data escolhida com a hora do registro.
- **Categoria é obrigatória** em `tasks.Input.Validate(aliases, categoryIDs)` e na imprevista (`Service.Categories`), mas item antigo pode não ter (`category_id` com `omitempty`). O 400 de categoria leva o código em `error` (`invalid_icon`/`invalid_color`) e as mensagens em `fields`.
- **Mover categoria não é transacional**, mas é idempotente: `tasks.Repository.SetCategory` (UpdateItem com condição `category_id = :from`, soma `version`; vale para tarefa excluída) e `PutUnplanned` em cada imprevista. Repetir termina o que faltou. `in_use` e o mover leem `Tasks.ListAll` (inclui excluídas) e `ListUnplannedByCategory` (o `history-index` inteiro com filtro).
- **Histórico pega a categoria atual da tarefa** por `ListAll` (excluída também); a imprevista usa a gravada nela.
- **`kind = "done"` só existe em ocorrência feita** (o `history-index` é esparso). Toda gravação de feita precisa dele; desfazer/pular/delegar gravam sem. Feitas de antes do índice não têm `kind` e não aparecem no histórico nem nas horas.
- **Cursor do histórico** é o `LastEvaluatedKey` em JSON base64url, validado ao decodificar (400 se inválido). `Limit` do DynamoDB conta itens antes do `FilterExpression` (filtro por pessoa): o store repete a query até encher a página.
- **Horas leem o `history-index`** com `resolved_at BETWEEN from AND to+1`: funciona porque `resolved_at` é RFC3339 no fuso de SP e começa pela data civil. Mudar o formato ou o fuso de `resolved_at` quebra as horas; o filtro por `resolved_date` em Go é só a rede de segurança.
- **Aviso de tarefa nova é síncrono**, antes da resposta do `POST /tasks` (timeout total de 4 s): a Lambda congela depois de responder, e um envio em goroutine poderia nunca sair. Falha no aviso só loga; nunca derruba o 201.
- **404/410 do serviço de push apagam a inscrição** (aparelho desinstalou ou revogou). Outros erros ficam no log e a inscrição fica.
- **Assunto VAPID é `https://<SITE_CDN_DOMAIN>`**, sem e-mail: a lib prefixa `mailto:` em qualquer coisa que não comece com `https:`, e a Apple recusa assunto inválido.
- **Trocar as chaves VAPID invalida todas as inscrições** do stage: cada aparelho precisa ativar os avisos de novo (o front regrava a inscrição ao abrir, mas uma inscrição feita com a chave antiga não vale).
- **GSI novo em tabela existente:** o CloudFormation cria só um por atualização.
- **Datas de ocorrência são civis** (`occurrences.Date`, meia-noite UTC); "hoje" vem de `Now()` em `America/Sao_Paulo`. Não misture com `time.Time` local.
- **Fuso**: `start_date` e timestamps usam `America/Sao_Paulo`. O `import _ "time/tzdata"` em `httpapi/tasks.go` embute o fuso no binário; o `provided.al2023` não garante `/usr/share/zoneinfo`.
- **Validação vive no back** (`tasks.Input.Validate`); o front repete só nome, duração e dias para responder rápido. Campo novo: regra no back primeiro.
- Com `repeat_from = completion`, `weekdays`/`month_day`/`month` são rejeitados (não se aplicam).
- IAM da Lambda é mínima (users: `GetItem`, `Scan`; categories: `GetItem`, `PutItem`, `DeleteItem`, `Scan`; tasks: `GetItem`, `PutItem`, `UpdateItem`, `Scan`; occurrences: `GetItem`, `PutItem`, `DeleteItem` (o Desfazer e a imprevista), `Query` na tabela, no `resolved_date-index` e no `history-index`; push: `PutItem`, `DeleteItem`, `Scan`). `TransactWriteItems` usa as permissões de cada item. Tabela ou ação nova exige statement novo.

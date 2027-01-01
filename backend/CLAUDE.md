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

- `cmd/lambda`: handler (`lambdaevent.Handler`: job agendado ou ginadapter V2). `cmd/local`: o mesmo router em `:8080`.
- `internal/app`: liga config + AWS + router e devolve `App{Router, Occurrences}` (o serviço que o job usa). Única peça sem teste (só wiring).
- `internal/lambdaevent`: separa o evento da Lambda: `{"job": "<nome>"}` (EventBridge) roda o job do mapa; o resto vai para o HTTP API.
- `internal/config`: variáveis de ambiente; falta de obrigatória = erro na partida.
- `internal/auth`: senha → alias (tempo constante), JWT HS256 com `sub` = alias, middleware que põe o alias no contexto (`auth.Alias(c)`).
- `internal/categories`: categorias das tarefas. `options.json` (embutido; JSON inválido = panic na partida) com as cores e ícones aceitos, `Input.Validate` (`ValidationError` com `Code` = `invalid_icon`/`invalid_color`/`dados inválidos` e `Fields`) e `Repository` (DynamoDB + `MemoryRepository`).
- `internal/users`: tabela de usuários (`id`, `name`, `color`, `color_bg`). `MemoryRepository` é o fake dos testes.
- `internal/tasks`: cadastro de tarefas. `Input.Validate` (regras por campo, devolve `FieldErrors`) e `Repository` (DynamoDB + `MemoryRepository`, que tem `Raw` para ver item excluído).
- `internal/occurrences`: ciclo das ocorrências. `schedule.go` (tipo `Date` civil, `Dates`, `FirstOnOrAfter`, `AddInterval`, `WindowEnd`), `series.go` (gerador da série: `slots` devolve as ocorrências em aberto até uma data, com dono e fantasma; `vezToday`; `nextAfter`), `service.go` (`Today`, `Complete`, `Skip`, `Delegate`, `AdjustDuration`, `Undo`), `future.go` (`RefreshFuture`, `RefreshAll` = job, `ResetFuture`), `day.go` (`Day`, `addForecast`), `next.go` (`Next`: a próxima ocorrência em aberto de uma tarefa, inclusive depois da janela), `category.go` (`CategoryUsage`, `MoveCategory`), `unplanned.go` (tarefa imprevista: `CreateUnplanned`, `DeleteUnplanned` e os desvios de `Complete`, `Delegate`, `Undo` e `AdjustDuration`), `history.go` (`HistoryFilter`), `hours.go` (`Hours`: uma `Entry` por pessoa e tarefa, e o total de cada pessoa como a soma delas) e `store.go`/`dynamo.go` (`Store`: DynamoDB + `MemoryStore`).
- `internal/push`: inscrições de web push (`Repository`: DynamoDB + `MemoryRepository`), `Notifier.TaskCreated` (avisa só quem não cadastrou) e `WebPushSender` (lib `webpush-go`, VAPID). `cmd/vapid-keys` gera o par para o script.
- `internal/httpapi`: rotas e CORS. `tasks.go` tem `/users`, o CRUD de `/tasks` e `GET /tasks/:id/next` (`{due_date, assignee, overdue}`); `occurrences.go` tem `GET /today`, `GET /day/:date` (de amanhã ao fim da janela), `GET /history?by=|unplanned=1&category=c1,-&cursor=` (`-` = sem categoria), `GET /hours?from=&to=[&forecast=1]` (até 31 dias; `totals` por pessoa e `entries` por pessoa e tarefa, sem ordem), `POST /occurrences/:taskId/:due/{complete,skip,delegate,undo}`, `PATCH /occurrences/:taskId/:due`, `POST /unplanned` e `DELETE /occurrences/:taskId/:due` (só imprevista); `categories.go` tem o CRUD de `/categories`, `GET /categories/:id` (com `in_use`) e `POST /categories/:id/move`; `push.go` tem `POST`/`DELETE /push/subscriptions` e o aviso do `POST /tasks`. `Deps.Now`/`Deps.NewID` são injetáveis nos testes.

## Armadilhas

- **Rota nova que precisa de login vai no grupo `authed`** de `internal/httpapi/router.go`. Registrada direto no `r`, fica aberta.
- **Segredos são resolvidos em deploy-time** (`${ssm:...}` no `serverless.yml`): trocar uma senha no SSM só vale após redeploy. Parâmetro inexistente quebra o deploy inteiro: os `/casinha/{stage}/vapid-*` precisam existir (rode `scripts/create-vapid-keys.sh <stage>`) antes do primeiro deploy do stage.
- **`Parse` recusa alias que não está nas senhas configuradas**: token emitido para um alias removido deixa de valer.
- **CORS**: só `https://<SITE_CDN_DOMAIN>` (exato, sem subdomínio) e `http://localhost:*`. Não é controle de acesso; curl passa.
- **Bucket do site com OAC**: chave inexistente devolve 403, não 404; por isso o fallback SPA trata os dois.
- **Tabelas com `DeletionPolicy: Retain`**: remover o stack não apaga dados; recriar com o mesmo nome falha até apagar a tabela à mão.
- **Exclusão de tarefa é virtual** (`deleted_at` RFC3339). O `Repository` já esconde excluídas em `List`/`Get` e recusa `Update`/`SoftDelete` nelas; **toda leitura nova de tarefas** precisa ignorar `deleted_at` também (histórico e horas leem ocorrências e, de propósito, mantêm as feitas de tarefa excluída); `Today` parte de `Tasks.List`, que já filtra. Na tabela de tarefas não existe `DeleteItem` na IAM.
- **Pendente até hoje não tem registro.** Pela data prevista, pendentes = datas da série depois de `settled_through` até hoje sem registro resolvido; a partir da conclusão, só a concreta (sai de `next_due`). Tarefa sem esses campos (anterior à feature) assume `start_date − 1` e `start_date`.
- **Ocorrências futuras gravadas (`planned`/`ghost`) são derivadas**: a verdade é a regra + os registros com estado. Toda leitura de registros com estado precisa ignorá-las (`derived()`; `records()` já filtra) e toda ação confere a série (`loadPending` → `slots`), nunca o item gravado.
- **`RefreshFuture` refaz, nunca edita**: calcula o conjunto (de amanhã ao fim da janela), grava o que mudou e apaga o que sobrou, com `PutItem`/`DeleteItem` condicionais em paralelo (só em chave vazia ou `planned`/`ghost`). Roda depois do commit de cada ação (`s.refresh`) e antes da resposta de criar/editar/excluir tarefa (`h.refreshFuture`); falha só loga. Ação ou rota nova que muda a série precisa chamar um dos dois.
- **Vez de hoje na alternada pela data prevista** = `assignee` + as feitas antecipadas com data em (`turn_synced`, hoje] (`vezToday`). Toda ação grava essa vez com `turn_synced = hoje` (`syncTurn`) antes de mexer; o refresh/job grava quando uma antecipada chega sem ação. O `PUT` que troca a vez ou o modo grava `turn_synced = hoje`.
- **Job** `refresh-future` (00:10 SP, `cron(10 3 * * ? *)`, `input: {job: refresh-future}`) refaz as tarefas ativas; o CI também invoca logo depois do deploy. Job novo: entrada no mapa de `cmd/lambda/main.go` + evento `schedule`.
- **Toda ação grava tarefa + ocorrência numa transação** com condição de `version` (`tasks.VersionCondition`; item sem `version` conta como 0). O `PUT /tasks/:id` também confere e soma `version` (409 em conflito). Escrita nova na tarefa precisa somar `version`, senão uma ação concorrente sobrescreve.
- **Desfazer vale para qualquer resolução.** A de `last_resolved` restaura o `prev` inteiro (vez, `next_due`, `turn_synced`), com `settled_through = min(prev, atual)` para não esconder uma antiga já reaberta; a partir da conclusão, apaga na mesma transação o passe da concreta que deixou de ser (`Commit` aceita várias `Change`). Uma mais antiga só reabre aquela data: volta pendente se é da regra atual (pela data prevista) ou se a contagem recomeçou nela (a partir da conclusão), senão só some. Mudar a regra zera `last_resolved`.
- **`next_due` pode apontar para uma data já resolvida:** o `PUT` com regra nova grava hoje, mesmo se a de hoje já foi feita. A concreta é `st.concrete(recs)` (o primeiro dia livre a partir de `next_due`), nunca `next_due` direto; antes disso, a tarefa sumia da Hoje.
- **`rule_start` ancora a série** (vazio = `start_date`); o `PUT` grava hoje quando a regra muda. Sem ele, reabrir uma data antiga traria de volta as atrasadas da regra anterior. Regra nova também chama `ResetFuture`: as passadas de data futura somem (feitas e puladas futuras ficam).
- **Tarefa imprevista não tem tarefa** (`task_id = unplanned:<uuid>`): grava sozinha (`PutUnplanned`/`DeleteUnplanned`), sem transação nem `version`. No lugar delas, `PutUnplanned(occ, prev)` só grava se o registro ainda está com `status`, `assignee`, `duration` e `category_id` como foram lidos (senão, 409), e `DeleteUnplanned` só apaga se o `status` ainda é o que a pessoa viu (`?status=`). `Complete`, `Delegate`, `Undo` e `AdjustDuration` desviam por `IsUnplanned` antes de ler a tarefa; `Skip` não desvia e dá 404 naturalmente (a tarefa não existe).
- **A imprevista pendente fica no `history-index` com `kind = "open"`** e `resolved_at` = data prevista, porque o índice exige o campo; `MarshalJSON` o tira da resposta. `ListOpenUnplanned` a entrega ao `Today`, ao `Day` e ao `addForecast`. O índice atrasa um pouco: o `Today` lê as abertas antes das feitas, e a que vier nas duas vale como feita.
- **Imprevista antiga (de quando nascia feita) não tem `expected_duration`**: use `expected()`, que cai na `duration`.
- **Categoria é obrigatória** em `tasks.Input.Validate(aliases, categoryIDs)` e na imprevista (`Service.Categories`), mas item antigo pode não ter (`category_id` com `omitempty`). O 400 de categoria leva o código em `error` (`invalid_icon`/`invalid_color`) e as mensagens em `fields`.
- **Mover categoria não é transacional**, mas é idempotente: `tasks.Repository.SetCategory` (UpdateItem com condição `category_id = :from`, soma `version`; vale para tarefa excluída) e `PutUnplanned` em cada imprevista, relida antes (a lista vem do índice, e gravar a cópia dele desfaria uma conclusão recente). Repetir termina o que faltou. `in_use` e o mover leem `Tasks.ListAll` (inclui excluídas) e `ListUnplannedByCategory` (o `history-index` inteiro com filtro).
- **Histórico e horas pegam a categoria atual da tarefa** por `ListAll` (excluída também), e as horas também o título; a imprevista usa os gravados nela.
- **`kind = "done"` só existe em ocorrência feita** (o `history-index` é esparso; o outro valor é o `open` da imprevista pendente). Toda gravação de feita precisa dele; desfazer/pular/delegar uma tarefa gravam sem. Feitas de antes do índice não têm `kind` e não aparecem no histórico nem nas horas.
- **Cursor do histórico** é o `LastEvaluatedKey` em JSON base64url, validado ao decodificar (400 se inválido). `Limit` do DynamoDB conta itens antes do `FilterExpression` (filtro por pessoa): o store repete a query até encher a página. A categoria é filtrada em Go (`HistoryFilter.match`), porque mora na tarefa e não na feita: lê blocos de `historyBatch`, e a página que enche no meio do bloco devolve como cursor a chave da última feita entregue (`cursorOf`).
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
- IAM da Lambda é mínima (users: `GetItem`, `Scan`; categories: `GetItem`, `PutItem`, `DeleteItem`, `Scan`; tasks: `GetItem`, `PutItem`, `UpdateItem`, `Scan`; occurrences: `GetItem`, `BatchGetItem` (o `/day`), `PutItem`, `DeleteItem` (o Desfazer, a imprevista e as ocorrências futuras), `Query` na tabela, no `resolved_date-index` e no `history-index`; push: `PutItem`, `DeleteItem`, `Scan`). `TransactWriteItems` usa as permissões de cada item. Tabela ou ação nova exige statement novo.

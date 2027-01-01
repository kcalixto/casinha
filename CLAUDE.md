# Casinha: handoff de design para implementação

PWA de tarefas domésticas para um casal (UserA e UserB). O critério de justiça é o **tempo trabalhado**. Monorepo: `frontend/` (React + Vite + TS, PWA em S3 atrás de CloudFront) e `backend/` (Go + gin numa única AWS Lambda via Serverless Framework v3, DynamoDB, `sa-east-1`), deploy por GitHub Actions.

- Requisitos de produto: `docs/mvp.md` (fonte da verdade para regras de negócio e para o que está fora do MVP).
- Features planejadas depois do MVP: `docs/roadmap.md` (ordem de execução, decisões do dono e detalhes de implementação de cada item).
- Visual e telas: `telas/*.dc.html` (fonte da verdade para layout, cores, textos e espaçamentos).

## Sobre os arquivos `telas/*.dc.html`

São mockups exportados de um canvas de design. Use-os como **referência visual**, não como código para reaproveitar:
- Os estilos estão inline em cada elemento: copie valores (cores, tamanhos, raios, gaps) daí.
- `<x-dc>`, `<sc-for>`, `<sc-if>`, `{{ ... }}` e `class Component extends DCLogic` são de um runtime de mockup que não existe aqui. Ignore-os; o bloco `<script type="text/x-dc">` às vezes traz dados de exemplo e a lógica de estado da tela, úteis como referência.
- `support.js` não existe; os arquivos não abrem sozinhos no navegador.
- Os dados (tarefas, horas) são exemplos.

| Arquivo | Tela |
|---|---|
| `Main.dc.html` | Design system (cores, tipografia, componentes) |
| `Login.dc.html` | Login só com senha |
| `InstalarIphone.dc.html` / `InstalarAndroid.dc.html` | Guia de instalação do PWA (passo 1 de 2) |
| `Notificacoes.dc.html` | Pedido de permissão de web push (passo 2 de 2) |
| `HomeUserA.dc.html` | Hoje, meu painel (com atrasadas) |
| `HomeUserB.dc.html` | Hoje, painel da outra pessoa (com aviso pós-conclusão) |
| `Feita.dc.html` | Folha "Quanto tempo levou?" (ajuste opcional do tempo) |
| `Acoes.dc.html` | Folha de ações da tarefa (abre ao tocar na linha; o ⋯ dos mockups saiu) |
| `Tarefas.dc.html` | Lista de tarefas |
| `NovaTarefa.dc.html` | Cadastro/edição de tarefa |
| `Horas.dc.html` | Versão antiga de Horas; a tela atual não tem mockup (regras em "Horas", abaixo) |

## Tokens

- Fonte: **Nunito** (400, 600, 700, 800), Google Fonts.
- Cores:
  - fundo `#F4F2F8`, superfície `#FFFFFF`, borda `#E7E3EF`
  - texto `#2B2840`, texto suave `#6B6880`
  - pessoa: vem da tabela de usuários (`color` / `color_bg`), não é constante no front. Valores iniciais do seed:
    - `user-a` `#3B6FB6` / fundo `#E3ECF8`
    - `user-b` `#B4492A` / fundo `#FBE6DE`
  - atrasada `#9A5B00` (texto `#7A4800`) / fundo `#FFF3D6`
  - feita `#2F7D5B` / fundo `#E2F2EA`
  - barra inferior ativa: pílula `#ECE8F4`
- **Tema escuro:** segue o sistema (`prefers-color-scheme`), sem opção nos Ajustes. Tokens no escuro:
  - fundo `#17151F`, superfície `#221F2D`, borda `#34303F`, texto `#ECE9F4`, texto suave `#A7A3B8`
  - atrasada `#E0A84A` (texto `#F1C27A`) / fundo `#3A2D14`; feita `#5CC097` / fundo `#173328`; barra ativa `#2E2A3B`
  - preenchimento forte (botão principal, chip marcado) claro `#ECE9F4` com texto `#17151F`
  - cor de pessoa: o banco guarda só os valores do claro. No escuro o front deriva o fundo (`color` a 22% sobre a superfície) e o texto (`color` com 35% de branco); avatar e círculo usam `color`.
- Tipografia: título 28/800 · seção 18/800 · tarefa 16/700 · corpo 15/400 · detalhe 13/600.
- Raios: cartão 18, blocos 24, folhas (bottom sheet) 28 no topo, botões em pílula (999).
- Toque: toda área clicável tem no mínimo 44×44 px. Botão principal: 56 px de altura, fundo `#2B2840`.
- Ícones: SVG de traço (stroke 2, pontas arredondadas). Sem emoji.
- A cor de cada pessoa marca o que é dela: avatar, círculo de concluir, topo do painel.

## Navegação

- Login → (só na primeira vez: instalar → ativar avisos) → Hoje.
- Barra inferior com 4 abas: **Hoje · Tarefas · Horas · Ajustes**. Ajustes (sem mockup; segue os tokens) mostra quem entrou, leva ao **Histórico de tarefas**, liga e desliga os **avisos de tarefa nova**, leva às **Categorias** (logo abaixo dos avisos), oferece instalar o app (fora do modo standalone) e tem o **Sair** (que também desliga os avisos daquele aparelho). A Hoje não tem Sair.
- Na Hoje, os avatares (iniciais do nome) no topo trocam entre os dois painéis. Ao abrir, mostra o painel de quem está logado.
- O guia de instalação detecta o sistema (iOS/Safari ou Android/Chrome) e abre na tela certa, com link para trocar.
  - Android: botão "Instalar app" usa `beforeinstallprompt`; passos manuais como alternativa.
  - iPhone: passos Compartilhar → "Adicionar à Tela de Início".
  - Se o app já está em modo standalone, pule o guia.
- O pedido de notificação só aparece depois da instalação (no iOS, push só funciona no PWA instalado) e é disparado pelo toque em "Ativar avisos".

## Comportamentos de interface

- **Concluir em um toque:** o círculo à esquerda conclui a tarefa com a duração média. Mostra um aviso (toast) com "Ajustar" (abre a folha `Feita`) e "Desfazer".
- Concluir uma tarefa do outro painel faz de quem tocou o executor ("Feita por você").
- **A feita aparece nos dois painéis**: no do responsável (o da ocorrência, já com o Passar) e, quando quem fez é outra pessoa, também no de quem fez.
  - No painel do responsável: "Feita por {quem fez} · 20 min", com o avatar de quem fez.
  - No painel de quem fez: "Feita por {quem fez} · 20 min · era de {responsável}", com o avatar do responsável. Quem está olhando vira "você" / "sua" ("era sua").
  - O progresso ("1 de 3 feitas") e a barra do dia contam a feita só no painel do responsável. As duas linhas abrem as mesmas ações, e desfazer em qualquer uma tira a feita dos dois painéis.
- **Barra do dia:** em Hoje, nos dois painéis, o topo mostra quanto do dia já foi feito: "Seu dia" (ou "Dia de Bruno"), "10 min de 50 min" e a barra na cor da pessoa, com a casinha do app na ponta. Decisão do dono, que substitui o resumo em texto dos mockups.
  - Feito = tempo real das feitas do dia. Total = feito + duração média das que estão em aberto, com as atrasadas.
  - Em 100%: "Seu dia completo!" e o total. Se foi uma **Feita** que completou o painel aberto, há um efeito na tela: dura até 4 s, não segura nenhum toque e some sozinho, ou antes, se ela for desfeita. Pular, passar, excluir ou abrir o app com o dia completo só enche a barra. Com `prefers-reduced-motion`, não há efeito.
  - Dia sem nada feito nem em aberto: "Seu dia: nada pendente", sem barra. Os dias futuros continuam com o resumo em texto.
- **Tocar na linha**, fora do círculo, abre a folha de ações: Feita · Passar para [outra pessoa] (delegar) · Pular esta vez (= deletar só a ocorrência) · Ver e editar tarefa. O alvo é a linha inteira, na Hoje e no Histórico. Decisão do dono, que substitui o ⋯ dos mockups.
- **Aba Tarefas:** três filtros, que somam: categoria (várias), repetição (Data prevista · A partir de quando feita) e tipo (Fixa · Alternada, pelo "Quem faz"). Nos dois últimos vale uma opção só, e tocar nela já aplica. Com filtro, o subtítulo vira "3 de 8 tarefas"; sem resultado, há "Limpar filtros". Não são lembrados ao sair da tela.
- **Tocar na tarefa**, na aba Tarefas, abre uma folha com a próxima ocorrência ("sexta, 01/01 · vez de Ana") e "Editar tarefa". Feita, Passar e Pular ficam só na Hoje.
  - A próxima é a primeira em aberto de hoje em diante, com a pessoa dela: respeita a passada e ignora a feita, a pulada e as atrasadas.
  - A partir de quando feita, se a ocorrência está atrasada, mostra essa ("Atrasada desde…"): a seguinte só existe quando ela for resolvida.
  - Depois do fim da janela de projeção (a anual, por exemplo), a data sai da regra e leva o ano.
- **Atrasadas:** faixa compacta no topo do painel, só se houver alguma. **Cada ocorrência acumulada é uma linha própria**, com a data ("ontem", "domingo", "08/12") e as próprias ações (concluir, pular, passar, editar). Decisão do dono, que substitui o selo "×N" dos mockups. Sem atrasadas: linha discreta "Nada atrasado".
- **Passar (delegar) vale só para aquela ocorrência.** Na alternada, quem conclui faz a vez ir para a outra pessoa; pular não muda a vez.
- **Desfazer** vale para qualquer conclusão, feita por qualquer um: pelo aviso logo depois, ou tocando na linha feita (Hoje e Histórico), que também tem "Ajustar tempo". Desfazer a última ação da tarefa restaura tudo (inclusive a vez); uma conclusão mais antiga só volta a ficar pendente, sem mudar a vez.
- **Histórico:** as feitas, por dia (mais recente primeiro), com quem fez e o tempo, e carregamento ao rolar. Dois filtros, que somam: quem fez (Todos · cada pessoa · Imprevistas) e categoria. Tarefa excluída continua no histórico, sem ações.
- **Carregando:** skeleton (blocos com brilho), nunca tela em branco nem "Carregando…". Ação em andamento marca a própria linha (círculo enchendo ao concluir, pulso nas outras).
- **Animações:** folhas sobem/descem, aviso entra/sai, linhas entram com fade, ✓ desenhado ao concluir, botões afundam no toque. Tudo some com `prefers-reduced-motion`.
- Editar a regra de repetição de uma tarefa recomeça a contagem a partir de hoje: as atrasadas da regra antiga somem. Se a de hoje já foi feita ou pulada, a próxima é a seguinte da regra; na Data Subjetiva, o primeiro dia livre (amanhã). Os passes de datas futuras também somem; feitas e puladas de datas futuras continuam valendo se a regra nova tem aquela data.
- Feitas do dia ficam no fim da lista, riscadas, com quem fez e o tempo.
- **Voltar para o app** (do fundo) recarrega o dia aberto na Hoje; se o dia virou, volta para Hoje.
- Salvar uma tarefa nova dispara web push **só para a outra pessoa** (todos os aparelhos dela): "{nome} cadastrou: {título}". Quem cadastrou não recebe. Tocar no aviso abre a aba Tarefas. Decisão do dono, que substitui o "os dois recebem".
- **Tarefa imprevista:** um afazer avulso, que não entra na lista de tarefas nem mexe em série nenhuma. Nasce pendente, é concluída como as outras e só some quando alguém a exclui.
  - Botão flutuante "Imprevista" na Hoje (nos dois painéis) abre a folha: nome (sugere as tarefas cadastradas; escolher uma preenche duração e esforço, editáveis), data (de hoje ao fim da janela de projeção; começa no dia aberto na tela), duração (1–240, começa em 20), esforço (começa em Leve) e quem faz (começa no dono do painel aberto).
  - Salvar mostra o aviso "{título}: pendente para hoje", "para amanhã" ou "para 05/01", sem Desfazer.
  - Pendente, aparece com o selo "Imprevista" no dia escolhido, no painel de quem faz; passado o dia, fica nas atrasadas. Ações: Feita, Passar e Excluir. Não tem Pular (sem próxima vez, seria excluir) nem edição.
  - Feita, vale como as outras: fez quem tocou, conta no dia em que foi feita (com "adiantada de…" se foi antes da data) e tem Ajustar tempo, Desfazer e Excluir.
  - Desfazer a devolve pendente, na data e com a pessoa de antes.
  - **Excluir**, na pendente e na feita, na Hoje e no Histórico, pede confirmação e apaga de vez; a feita deixa de contar horas. Se a outra pessoa a concluiu ou desfez depois que a tela carregou, não apaga: avisa e recarrega.
  - Cadastrar, inclusive para a outra pessoa, não dispara web push.
- **Categoria:** toda tarefa tem uma (nome, cor e ícone), escolhida no cadastro da tarefa e no da imprevista. Obrigatória ao salvar; tarefa e imprevista antigas ficam sem até alguém editar (aparecem sem ladrilho, ou como "Sem categoria" em Horas, e o formulário exige escolher).
  - Cadastro em Ajustes → Categorias: nome (1–30, sem repetir ignorando acento e caixa), cor e ícone escolhidos de **listas fechadas** (12 cores, ~50 ícones do Lucide), com preview ao vivo. Sem categorias cadastradas, os formulários levam até lá.
  - Aparece como ladrilho (ícone na cor da categoria sobre fundo da mesma cor): na lista de Tarefas (com o nome no detalhe), na Hoje, no Histórico e em Horas.
  - **Filtro por categoria** (Histórico, Tarefas e Horas): o chip "Categoria" abre uma folha com todas as cadastradas e "Sem categoria", para marcar uma ou mais. As marcas só valem no Aplicar; Limpar desmarca tudo; fechar não muda nada. O filtro usa a categoria que aparece na linha e não é lembrado ao sair da tela. Sem categorias cadastradas, o chip não aparece.
  - Escolher uma sugestão na imprevista também preenche a categoria.
  - A tarefa mostra sempre a categoria **atual** dela (inclusive no histórico, mesmo excluída); a imprevista guarda a própria.
  - **Excluir só vazia:** a edição mostra quantas tarefas (inclusive excluídas) e imprevistas (pendentes e feitas) a usam, com "Mover tudo para…" outra categoria; vazia, aparece "Excluir categoria".
- **Horas:** em que o tempo do mês foi gasto e quanto do esperado cada pessoa já fez, sem comparação nem diferença entre as duas. Conta as feitas pelo `done_by` (inclusive de tarefa excluída); pulada e desfeita não contam.
  - **Mês:** abre no atual. As setas andam de mês em mês, e tocar no nome abre a grade dos 12 meses, com setas de ano. Volta sem limite e avança até o 3º mês depois do atual (o fim da janela de projeção).
  - **Filtros:** pessoa (Todos · cada uma) e categoria. Valem para a tela inteira e continuam ao trocar de mês.
  - **Pizza** do tempo por categoria, na cor dela, da maior para a menor ("Sem categoria" em cinza), com o total. Embaixo, a lista com nome, tempo e porcentagem. Tocar na fatia ou na linha abre a folha da categoria: uma linha por tarefa, com quantas vezes e quanto tempo; a imprevista leva o selo.
  - **Rodapé**, por pessoa: a porcentagem, "4h 50min de 7h" e a barra na cor dela. É o feito contra o esperado (feito + em aberto até o fim do mês).
  - No mês atual e no passado, a pizza é o feito. O passado não tem esperado nem barra, porque não sobra nada em aberto. No futuro, a pizza é o previsto, e as barras ficam em 0%.
  - Porcentagem inteira: só é 100% com tudo feito, e nunca 0% com algum tempo.
  - Em aberto = as ocorrências de hoje até o fim do mês, cada uma pela duração média atual da tarefa, para o dono dela: no mês atual, as pendentes de hoje e as atrasadas; depois, as concretas, as fantasmas e as passadas (para quem recebeu). A imprevista em aberto entra pela duração dela, para quem faz. Pulada e feita antes da hora não entram (a feita já está no feito).

### Próximos dias e ocorrências futuras

Spec completa em `docs/proximos-dias-e-projecao.md`.

- **Janela de projeção:** de hoje até o fim do 3º mês depois do atual (em 22/12, até 31/03).
- **Na Hoje, a pílula `‹ Hoje ›`** anda pelos dias até o fim da janela ("Amanhã", "Sábado, 26/12"), e tocar no nome do dia volta para hoje; trocar de dia mantém o painel. Num dia futuro, cada painel mostra o previsto daquela data, com o resumo do dia ("2 tarefas no sábado · cerca de 1h05"): a passada aparece para quem recebeu; a pulada e a feita antes da hora somem. Atrasadas e "Nada atrasado" só em Hoje.
- **Data Fixa** (`repeat_from = due`): toda ocorrência é concreta, e qualquer data da janela aceita Feita (antecipar), Passar e Pular, mesmo com pendente hoje.
- **Data Subjetiva** (`repeat_from = completion`): só uma ocorrência é concreta (a pendente ou a próxima) e só ela aceita ações; Feita não vale no mesmo dia de uma resolução (a próxima cairia na data recém-feita). As seguintes são **fantasmas**: a previsão de cada uma supondo a anterior feita no dia previsto; com a concreta atrasada, contam de hoje. Fantasma não tem círculo nem toque e leva o rótulo "previsão".
  - Feita (no dia, atrasada ou antecipada): a próxima vai para hoje + intervalo. Pulada: para a data mais tarde entre hoje e a pulada, mais o intervalo. A próxima nunca cai numa data já resolvida: anda um dia até achar uma livre (as fantasmas também).
  - Desfazer a última resolução devolve a concreta anterior; a que deixou de ser concreta perde o passe.
- **Antecipada** conta as horas no dia em que foi feita, sai do dia previsto e aparece nas feitas de hoje e no histórico com "adiantada de sábado, 26/12".
- **Alternada no futuro:** até hoje, nada muda (as pendentes ficam com quem está na vez). Depois de hoje, cada data tem dono, como num calendário: a primeira data futura é da outra pessoa em relação ao dono da última pendente (sem pendente, de quem está na vez); daí em diante, a aberta é de quem está na vez e a vez passa; a passada é de quem recebeu e a vez passa para a outra; a feita antes passa a vez para quem não fez; a pulada não muda a vez.
- **Antecipar não muda a vez de hoje:** o efeito entra quando a data chega (aí a vez fica com quem não fez a antecipada). Trocar a vez à mão no formulário vale como está hoje.

## Autenticação e usuários

- Só dois usuários, sem cadastro. Cada um é identificado por um **alias fixo**: `user-a` e `user-b`.
- Login: a senha digitada é comparada com `/casinha/user-a-pass` e `/casinha/user-b-pass` (SSM). A que bater define o alias.
- Todo o contexto de autenticação usa **só o alias**: claim do JWT (secret `/casinha/jwt-secret`), contexto do gin, quem executou/é responsável em tarefas e ocorrências, inscrição de web push.
- Nome e cor de cada pessoa vêm da tabela de usuários (`id` = alias; `name`, `color`, `color_bg`). Nada disso fica hardcoded no código nem no SSM. Os nomes UserA/UserB nos mockups são dados, inclusive as iniciais A/B dos avatares (derivadas de `name`).

## Stack e estrutura

Estrutura, CI/CD e serverless seguem o padrão do projeto `../livraria` (consulte-o como referência).

- **Monorepo**: `frontend/` e `backend/`. Cada pacote ganha seu próprio `CLAUDE.md` (comandos e armadilhas do pacote) quando a pasta for criada; regras de negócio ficam só neste arquivo e em `docs/mvp.md`. Crie `AGENTS.md` como symlink para `CLAUDE.md`.
- **frontend/**: React + Vite + TypeScript. PWA: manifest e service worker (instalação e recebimento de web push). Testes com Vitest + Testing Library. Variáveis por modo do Vite (`.env.development` / `.env.production`: `VITE_API_URL`, `VITE_STAGE`, chave pública VAPID). `npm run dev`, `npm test`, `npm run check` (tsc), `npm run build`.
- **backend/**: Go + gin, uma única Lambda com todas as rotas (`httpApi: '*'`), adaptada com `aws-lambda-go-api-proxy` (ginadapter V2, payload do HTTP API). A mesma Lambda recebe o job agendado (`{"job": "refresh-future"}`); o handler separa os dois.
  - Runtime `provided.al2023`, arm64, binário `bootstrap` (`CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -tags lambda.norpc`).
  - O mesmo router roda local (`go run`, porta 8080) para desenvolvimento.
  - Layout sugerido: `cmd/lambda` (handler), `cmd/local` (servidor local), `internal/` (rotas, auth, acesso ao DynamoDB, web push), `serverless.yml`.
  - `go test ./...` e `go vet ./...`.

## Infra (Serverless Framework v3)

- `backend/serverless.yml`: `service: casinha`, `frameworkVersion: '3'`, `region: sa-east-1`, `stage: ${opt:stage, 'dev'}`, `deploymentBucket: kcalixto-serverless-framework`. Um stack por stage (`casinha-dev`, `casinha-prd`).
- **DynamoDB**: tabelas `casinha-tb-<nome>-{stage}`, PAY_PER_REQUEST, `DeletionPolicy: Retain`; IAM da Lambda restrito a elas. Atributos em snake_case inglês.
  - `casinha-tb-users-{stage}`: hash `id`, só dois registros (`user-a`, `user-b`) com `name`, `color`, `color_bg`.
  - `casinha-tb-categories-{stage}`: hash `id`; `name`, `color`, `icon` (nome do Lucide em kebab-case), timestamps. Cores e ícones aceitos ficam em `backend/internal/categories/options.json` (o front importa o mesmo arquivo). Exclusão é de vez, só sem uso.
  - `casinha-tb-tasks-{stage}`: hash `id`; título, `expected_duration` (1–120 min), esforço, `category_id`, frequência (`freq`, `interval`, `repeat_from`, `weekdays`/`month_day`/`month`), responsável (`assignee_mode`, `assignee` = fixa ou de quem é a vez), `start_date` e timestamps. Exclusão é virtual (`deleted_at`).
  - `casinha-tb-occurrences-{stage}`: hash `task_id`, range `due_date`; ocorrências com estado (`status` = `delegated`/`done`/`skipped`, `assignee`, `done_by`, `duration` 1–240, cópias de `effort`/`title`, `resolved_*`, `prev` para o Desfazer). Pendente de tarefa até hoje não tem registro: sai da regra. A tarefa imprevista é uma ocorrência sem tarefa: `task_id = unplanned:<uuid>`, `due_date` = data escolhida, `unplanned = true`, `expected_duration`, `category_id`, sem `prev`; é a única gravada como `pending`. GSI `resolved_date-index` (resolvidas do dia, na Home) e GSI esparso `history-index` (hash `kind` = `done` nas feitas e `open` nas imprevistas pendentes; range `resolved_at`, que na pendente é a data prevista) para o histórico, as horas e as imprevistas em aberto.
  - Também guarda as **ocorrências futuras sem estado**, de amanhã ao fim da janela: `status` = `planned` (concreta) ou `ghost` (fantasma), só com a chave, `assignee` e `generated_at` (sem `kind` nem `resolved_*`, fora dos índices). São derivadas da regra e dos registros com estado: refeitas depois de cada ação e de criar/editar/excluir a tarefa, e por um job diário às 00:10 de São Paulo na mesma Lambda (evento `schedule`), que também roda logo depois de cada deploy. As escritas delas são condicionais e nunca tocam num registro com estado.
  - A tarefa guarda o estado da série: `settled_through`, `next_due`, `last_resolved`, `rule_start` (desde quando vale a regra atual; âncora da série), `turn_synced` (alternada pela data prevista: até que data as feitas antecipadas já entraram na vez guardada) e `version` (trava otimista).
  - `casinha-tb-push-{stage}`: hash `endpoint` (um item por aparelho); `user` (alias), `p256dh`, `auth`, `created_at`. O mesmo aparelho entrando com o outro alias troca de dono. Fora do backup: as inscrições se refazem ao abrir o app.
- **Segredos** em SSM, resolvidos em deploy-time (rotação = redeploy): `/casinha/user-a-pass`, `/casinha/user-b-pass`, `/casinha/jwt-secret` e, **por stage**, `/casinha/{stage}/vapid-private-key` e `/casinha/{stage}/vapid-public-key` (gerados por `backend/scripts/create-vapid-keys.sh <stage>`; trocar invalida as inscrições do stage).
- **Site**: bucket S3 + distribuição CloudFront no próprio stack, no domínio padrão `*.cloudfront.net` (domínio próprio fica para depois). HTTPS é obrigatório para PWA e push. Fallback SPA (404 → `index.html`), `assets/*` com cache, resto sem cache, headers de segurança por ResponseHeadersPolicy. Outputs `SiteCdnId` e `SiteCdnDomain`; o domínio entra no CORS do gin por variável de ambiente.
- **Backup**: AWS Backup diário das tabelas (menos a de push) só em prd (condição `IsPrd`), retenção 7 dias.

## CI/CD (GitHub Actions)

- `.github/workflows/deploy.yml`.
- Job `test` em todo push e PR: back `go vet` + `go test`; front `npm ci`, `npm run check`, `npm test`.
- Job `deploy` só em push: `development` → dev, `main` → prd. Passos: build do binário Go → `npx serverless deploy --stage $STAGE` → build do front (com `VITE_VAPID_PUBLIC_KEY` lido de `/casinha/$STAGE/vapid-public-key`) → `aws s3 sync dist/ s3://<bucket> --delete` → invalidação do CloudFront lendo `SiteCdnId` do stack.
- Credenciais AWS em secrets do repositório (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`).

## Metodologia

- TDD estrito: teste RED antes de qualquer código de produção.
- `go vet`/`go test` e `npm run check`/`npm test` passam antes de commit.
- Deploy em dev para verificar após cada bloco de trabalho.
- Push na `main` = deploy em prd: só com autorização explícita do dono.
- Item do roadmap pronto: as regras de negócio dele vêm para este arquivo, e no `docs/roadmap.md` o item fica só com o status `feita` e o commit.

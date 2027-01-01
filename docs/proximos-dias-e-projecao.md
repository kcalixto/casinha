# Próximos dias e projeção do mês

**Status:** feita · **Commit:** `1fc6a8d`

> Depois desta spec, o "⋯" saiu e tocar na linha abre as ações ([03](features/03-toque-na-tarefa.md)). Onde se lê "⋯" aqui, leia o toque na linha.
>
> A tela de Horas também mudou ([07](features/07-horas-por-categoria.md)): é só por mês, e o previsto virou o esperado de cada pessoa. A conta do previsto é a mesma.

**Objetivo.** Ver o que cada pessoa tem para fazer nos próximos dias e saber quanto tempo cada uma vai trabalhar, para comparar.

**Partes.**
1. **Próximos dias na Hoje:** navegar de hoje para a frente, com as tarefas previstas em cada painel.
2. **Projeção nas Horas:** o tempo de cada pessoa na semana e no mês, somando o que já foi feito e o que está previsto, pela duração média das tarefas, inclusive em semanas e meses futuros.

As regras de negócio que já valem estão no `CLAUDE.md` da raiz e em `docs/mvp.md`. Esta spec diz só o que muda.

## Tipos de tarefa e de ocorrência

- **Data Fixa** (`repeat_from = due`, "Pela data prevista"): o calendário é certo. **Toda ocorrência é concreta.**
- **Data Subjetiva** (`repeat_from = completion`, "A partir da conclusão"): **só uma ocorrência é concreta por vez.**
  - A concreta é a pendente de hoje ou atrasada. Sem pendente, é a próxima (`next_due`).
  - As seguintes são **fantasmas**: a previsão de quando cada uma cai, supondo que a anterior é feita no dia previsto.
  - Com a concreta atrasada, as fantasmas começam em hoje + intervalo e andam um dia a cada dia de atraso.
  - Resolver a concreta (feita ou pulada) cria a próxima concreta e refaz as fantasmas.
- **Concreta aceita ações. Fantasma é só leitura:** sem círculo, sem ⋯ e com um indicador de previsão.

## Decisões do dono

- **Janela de projeção: do dia de hoje até o fim do 3º mês depois do atual.** Exemplo: em 22/12, até 31/03. A navegação da Hoje e a das Horas param no fim da janela.
- **Data Fixa: todas as ações valem em qualquer data futura** dentro da janela, mesmo com pendente hoje.
- **Data Subjetiva: só a concreta aceita ações.** Antecipar é proibido no mesmo dia de uma resolução.
- **Alternada: até hoje, nada muda.** Depois de hoje, cada data tem um dono, como num calendário.
- **A antecipada sai do dia previsto** e aparece no dia em que foi feita.
- **As ocorrências futuras são gravadas** por um job diário e refeitas pela API depois de cada ação na tarefa.
- **Horas: Semana e Mês avançam para o futuro**, até o fim da janela.
  - O período atual soma o feito e o previsto.
  - Os futuros mostram só o previsto.
  - A tela segue sem diferença entre os dois.
- **As atrasadas contam na projeção**, como se fossem feitas hoje.

## O que cada ação faz

| Ação | Data Fixa concreta | Data Subjetiva concreta | Data Subjetiva fantasma |
|---|---|---|---|
| **Feita no dia** | Conta as horas hoje. | Conta as horas hoje. A próxima concreta vai para hoje + intervalo. | Não acontece: a fantasma é sempre futura. |
| **Feita atrasada** | Conta as horas hoje, não no dia previsto. | Conta as horas hoje. A próxima concreta vai para hoje + intervalo, e não para a data prevista + intervalo. | Não acontece. |
| **Antecipada** (feita antes do dia) | Qualquer data da janela, mesmo com pendente hoje. Conta as horas hoje. | Só se a tarefa não foi feita nem pulada hoje. Conta as horas hoje. A próxima concreta vai para hoje + intervalo. | Não dá. Ela vira concreta quando a anterior é resolvida. |
| **Passada no dia** | Vai para a outra pessoa. | Vai para a outra pessoa. | Não acontece. |
| **Passada atrasada** | Vai para a outra pessoa. | Vai para a outra pessoa. | Não acontece. |
| **Passada antes do dia** | Qualquer data da janela. Vai para a outra pessoa. | Vai para a outra pessoa. | Não dá. |
| **Pulada no dia** | Não conta horas. | Não conta horas. A próxima concreta vai para hoje + intervalo. | Não acontece. |
| **Pulada atrasada** | Não conta horas. | Não conta horas. A próxima concreta vai para hoje + intervalo (conta da data em que pulou). | Não acontece. |
| **Pulada antes do dia** | Qualquer data da janela. Não conta horas. | Não conta horas. A próxima concreta vai para a data pulada + intervalo. | Não dá. |

Valem para todas as linhas:
- **Data Fixa:** a ação não muda as datas das outras ocorrências.
- **Data Subjetiva:** depois da ação, as fantasmas se refazem a partir da concreta.
- **Pulada na Data Subjetiva:** a próxima conta de hoje ou da data pulada, a que for mais tarde. No dia, dá no mesmo.
- **A antecipada sai do dia previsto** e aparece nas feitas de hoje, com "adiantada de sexta, 26/12".
- **Na alternada**, o dono das datas futuras se recalcula pela regra da próxima seção.
- **Desfazer** segue as regras atuais: se foi a última ação da tarefa, restaura tudo, inclusive a vez. Na Data Subjetiva, a concreta volta a ser a anterior, e a que deixou de ser concreta perde o passe, se tinha um. Uma resolução mais antiga só volta a ficar pendente, sem mudar a vez.

## Alternada: de quem é cada data

**Por que esta regra existe.** Para mostrar os dias futuros, o app precisa saber de quem é cada data. Hoje ele só guarda de quem é a vez agora.

**Até hoje, nada muda.** Na Hoje e nas atrasadas, as pendentes ficam com quem está na vez, menos as passadas, que ficam com quem recebeu.

**Depois de hoje, calendário.**
- **Primeira data futura:**
  - com pendente até hoje, a projeção supõe que cada uma é feita pelo dono, e a primeira data futura fica com a outra pessoa (a que não é dona da última pendente);
  - sem pendente, a primeira data futura fica com quem está na vez.
- **Daí em diante, data a data:**
  - em aberto: é de quem está na vez, e a vez passa para a outra pessoa;
  - passada: é de quem recebeu, e a vez passa para a outra pessoa;
  - feita antes do dia: a vez passa para quem não fez;
  - pulada: a vez não muda.

Exemplos com uma tarefa diária em que 20/12 é de A:

| Situação | 20/12 | 21/12 | 22/12 | 23/12 |
|---|---|---|---|---|
| Hoje é 20/12, nada acontece | A | B | A | B |
| Hoje é 20/12, e a de 20/12 é passada para B | B | A | B | A |
| Hoje é 20/12, e A pula a de 20/12 | pulada | A | B | A |
| Hoje é 20/12, e B faz a de 20/12 | feita por B | A | B | A |
| Hoje é 20/12, e a de 21/12 é passada para A | A | A | B | A |
| Hoje é 20/12, e B antecipa a de 22/12 | A | B | feita por B | A |
| Hoje é 21/12, e A esqueceu a de 20/12 | A (atrasada) | A | B | A |

**Antecipar uma data futura não muda a vez de hoje.** O efeito entra quando a data chega: daí em diante, a vez fica com quem não fez a antecipada. Fora isso, a vez continua como é: anda a cada ação de hoje ou atrasada.
- Exemplo: hoje é 16/12 e a vez é de B. A antecipa a de 18/12, que era dele. Em 17/12, B faz a dele e a vez vai para A. Em 18/12, a antecipada chega e a vez volta para B: a de 19/12 é de B, como o calendário previa.
- Trocar a vez à mão (no formulário da tarefa) vale como está hoje: as antecipadas que já chegaram não mudam mais essa vez.

## Exemplos de Data Subjetiva

Tarefa a cada 2 dias:
- **Hoje é 19/12, com a de 19/12 pendente:** ela é a concreta. 21/12 e 23/12 são fantasmas.
- **Hoje é 19/12, a concreta é 20/12 e as fantasmas são 22/12 e 24/12:** só a de 20/12 aceita ações, seja de quem for. Antecipada hoje, a concreta vira 21/12 e as fantasmas 23/12 e 25/12.
- **Hoje é 21/12, e a de 20/12 foi feita em 20/12:** a concreta é 22/12. Antecipada hoje, a próxima concreta vira 23/12.
- **Hoje é 21/12, e a tarefa foi feita hoje:** a concreta é 23/12. Hoje ela aceita Passar e Pular, e Feita só a partir de amanhã. Sem essa trava, a próxima cairia de novo em 23/12, na data que acabou de ser feita.
- **Hoje é 21/12, a tarefa foi feita hoje e depois desfeita:** a de 21/12 volta a ser a concreta, e a de 23/12 volta a ser fantasma. Se a de 23/12 tinha sido passada, o passe é apagado.
- **Hoje é 21/12, e a de 20/12 está atrasada:** as fantasmas passam a ser 23/12 e 25/12, e não mais 22/12 e 24/12.
- **Hoje é 19/12, a concreta é 21/12 e alguém a pula hoje:** a próxima concreta vai para 23/12.
- **A próxima nunca cai numa data já resolvida:** se a conta cair numa feita ou pulada, anda um dia até achar uma data livre. Exemplo, a cada 2 dias: em 16/12 a de 16 é feita (próxima 18) e a de 18 é pulada (próxima 20); em 17/12 a de 20 é antecipada (próxima 19); em 18/12 a de 19 é antecipada, e a conta dá 20, que já foi feita: a próxima vai para 21/12. As fantasmas seguem a mesma regra.

## Hoje: navegação e dias futuros

- **Navegação de dia em pílula no topo**, `‹ rótulo ›`:
  - os rótulos são "Hoje", "Amanhã" e, a partir daí, "Sexta, 26/12";
  - `‹` fica desabilitada em Hoje, e `›` fica desabilitada no fim da janela.
- **Num dia futuro, cada painel mostra as concretas e as fantasmas daquela data**, cada uma no painel do dono.
  - A passada aparece para quem recebeu.
  - A pulada some.
  - A feita antes da hora não aparece no dia previsto. Ela está nas feitas do dia em que foi feita.
  - A faixa de atrasadas e a linha "Nada atrasado" só aparecem em Hoje.
- **Linha fantasma:** sem círculo, sem ⋯ e sem ação ao tocar no nome. Leva um indicador de previsão (texto suave, borda tracejada e o rótulo "previsão").
- **Concreta da Data Subjetiva no dia de uma resolução:** sem círculo (Feita só amanhã); o ⋯ oferece Passar e Pular.
- **Os avatares continuam trocando de painel.** Trocar de dia mantém o painel aberto.
- **O resumo do topo acompanha o dia** ("3 tarefas na sexta").

## Projeção nas Horas

- **Navegação:** Semana e Mês avançam até o fim da janela.
  - No Mês, a seta `›` para no 3º mês depois do atual.
  - Na Semana, ela para na última semana inteira dentro da janela.
  - Para trás, continua como é.
- **Feito:** o que o `/hours` já soma (`resolved_date` no período, por `done_by`, com a duração real).
- **Previsto:** as ocorrências em aberto do período, de hoje em diante, concretas e fantasmas. Cada uma conta com a duração média atual da tarefa, para o dono dela.
  - No período atual, as atrasadas em aberto contam, para o dono de cada uma.
  - A passada conta para quem recebeu.
  - A pulada não conta.
  - A antecipada entra no feito do período em que foi feita e não é prevista de novo.
  - Tarefa excluída não tem previsão, mas as feitas dela continuam no feito.
- **Visual:**
  - **Período atual:** o número grande é o feito. Embaixo, "previsto na semana: 6h" ou "previsto no mês: 20h" (feito + previsto).
  - **Período futuro:** o número grande é o previsto, com o rótulo "previsto".
  - **Período passado:** como é hoje.
  - Sem diferença entre os dois.

## Mudar a regra de repetição

A série já recomeça a partir de hoje quando a regra muda.
- As ocorrências futuras gravadas se refazem pela regra nova.
- Os passes de datas futuras somem: eram da regra antiga.
- Feitas e puladas de datas futuras continuam valendo: se a regra nova tem aquela data, ela segue resolvida.
- As feitas continuam no histórico e nas horas.

## Ocorrências gravadas

**Até hoje, nada muda.** A Hoje e as atrasadas continuam calculadas pela regra da tarefa e pelos registros com estado. Assim uma falha do job nunca some com uma tarefa do dia.

**Do dia seguinte até o fim da janela, as ocorrências sem estado ficam gravadas** na tabela de ocorrências:
- `status = planned`: a concreta futura (todas as da Data Fixa e a próxima da Data Subjetiva);
- `status = ghost`: a fantasma da Data Subjetiva.
- Cada item guarda só a chave (`task_id`, `due_date`), o `status`, o dono (`assignee`) e `generated_at`. Título, duração e esforço vêm da tarefa na leitura, então editar esses campos não exige regravar nada.
- **Sem `kind` e sem `resolved_*`:** essas ocorrências não entram no `history-index` nem no `resolved_date-index`, ou seja, nem no histórico nem nas horas feitas.
- Os registros com estado continuam como estão: passada, feita e pulada.

**A verdade continua sendo a regra da tarefa e os registros com estado.** As gravadas são derivadas e podem ser refeitas a qualquer momento. Toda ação confere a regra antes de gravar, não o item gravado.

**`RefreshFuture(taskID)` refaz as ocorrências gravadas de uma tarefa.** O job e a API usam a mesma função, em três passos:
1. **`evaluateFuture`** calcula o conjunto certo, sem acesso ao banco: as concretas futuras e as fantasmas, com dono, a partir da regra e dos registros com estado.
2. **`PutFuture`** grava o que é novo ou mudou (dono ou tipo).
3. **`DeleteWithStatus`** apaga as gravadas que não estão mais no conjunto.

Regras do processo:
- **Gravar vem antes de apagar.** Uma falha no meio deixa sobra, que a próxima rodada limpa, e nunca buraco.
- **Nunca toca num registro com estado.** Toda escrita é condicional:
  - gravar só se o item não existe ou é `planned`/`ghost`;
  - apagar só se é `planned`/`ghost`.
  - Assim uma ação que grava uma feita no meio do processo nunca é sobrescrita.
  - `BatchWriteItem` não aceita condição, por isso são `PutItem`/`DeleteItem` condicionais em paralelo (umas 120 por tarefa diária).
- **A API refaz a tarefa de forma síncrona**, depois da transação da ação e antes de responder.
  - Refazem: Feita, Passar, Pular e Desfazer, além de criar, editar e excluir uma tarefa.
  - Ajustar o tempo não refaz, porque não muda datas nem donos.
  - Uma falha ao refazer não derruba a ação, que já foi gravada: ela só loga, e a próxima ação ou o job corrigem.
  - Cada execução loga a tarefa, quantas escritas fez e quanto tempo levou.
  - **Sem plano B automático.** Se o log mostrar lentidão, o dono avisa e aí se implementa a chamada assíncrona.
- **Job diário**, às 00:10 de São Paulo:
  - refaz todas as tarefas ativas, o que também estende a janela na virada do mês e faz as fantasmas das atrasadas andarem;
  - apaga as gravadas de data até hoje (as de tarefa excluída somem já no DELETE);
  - grava a vez de hoje quando uma antecipada chegou ao dia dela, para a lista de tarefas mostrar a vez certa;
  - falha só loga, e a próxima rodada ou ação corrige.
- O job roda na mesma Lambda, com um evento `schedule` (`{"job": "refresh-future"}`) no `serverless.yml`, e o handler separa o evento agendado do HTTP. O stack continua com uma Lambda só.
- **O deploy roda o job logo depois do `serverless deploy`**, para as gravadas já saírem do código novo. Falha nesse passo não segura o deploy do front.

## Implementação: back

- **Um gerador da série** em `internal/occurrences`. Ele recebe `(state, registros, de, até)` e devolve cada ocorrência com data, dono, tipo (concreta ou fantasma) e as ações permitidas.
  - Até hoje, dono como já é (a vez ou quem recebeu o passe). Depois de hoje, a regra do calendário.
  - Usado por `Today`, por `evaluateFuture` e para conferir as ações (`series.go`).
  - Reaproveita `Dates`, `FirstOnOrAfter` e `AddInterval` (`schedule.go`).
- **A vez guardada continua sendo a vez de hoje** (`assignee` da tarefa). Na alternada pela data prevista, a tarefa ganha `turn_synced`: até que data as antecipadas já entraram nessa vez.
  - A vez de hoje é a guardada mais as feitas antecipadas com data entre `turn_synced` e hoje (a mais recente decide: a vez fica com quem não fez).
  - Toda ação começa gravando essa vez e `turn_synced = hoje`. Feita de hoje ou atrasada passa a vez; resolver uma data futura não mexe nela.
  - Trocar a vez ou o modo no formulário grava `turn_synced = hoje`.
  - Tarefas existentes não precisam de migração (`turn_synced` vazio = nenhuma antecipada).
  - Na Data Subjetiva nada muda: a vez continua indo para quem não fez, a cada resolução.
- **`GET /day/:date`**, no grupo `authed`:
  - aceita de amanhã até o fim da janela (400 fora disso ou com data inválida); hoje continua no `/today`;
  - lê, para cada tarefa ativa, o item da data com um `BatchGetItem`;
  - devolve o formato do `/today`, com `ghost: true` nas fantasmas e `actions` (`complete`, `delegate`, `skip`) nas concretas, para o front não repetir as regras.
- **`loadPending`** aceita data futura. Fora das regras abaixo, devolve `ErrNotPending`.
  - Na Data Fixa, qualquer data da série dentro da janela.
  - Na Data Subjetiva, só a concreta, com Feita bloqueada no mesmo dia de uma resolução.
- **`Skip`** na Data Subjetiva: a próxima vai para a data mais tarde entre hoje e a data pulada, mais o intervalo.
- **`Undo`** da última resolução na Data Subjetiva apaga, na mesma transação, o passe da concreta que deixa de ser concreta.
- **`GET /hours?from=&to=&forecast=1`:** cada total ganha `forecast_minutes` e `forecast_count`, de hoje (ou de `from`, se for depois) até `to`, limitado ao fim da janela.
  - Se o período contém hoje, somam as pendentes de hoje e as atrasadas, pelo cálculo da `Today`.
  - Somam também as gravadas e as passadas de amanhã em diante (Query por tarefa com `due_date BETWEEN`).
  - O front pede o previsto no período atual e nos futuros.
- **Mudar a regra:** o `PUT` apaga as passadas de data futura (`ResetFuture`) e refaz as gravadas. Criar, editar e excluir uma tarefa também refazem.
- **IAM:** `BatchGetItem` na tabela de ocorrências. `PutItem` e `DeleteItem` avulsos regravam as futuras.
- **Sem tabela nem índice novo.**

## Implementação: front

- **`Home.tsx`:**
  - ganha o estado `day` e busca `/day/:date` fora de Hoje;
  - as ações vêm de `actions`;
  - a linha fantasma não tem círculo, ⋯ nem toque no nome, e mostra o indicador de previsão.
- **`components/DayNav.tsx`:** a pílula `‹ rótulo ›` com os tokens do app, com setas de 44 px e raio 999.
- **`lib/today.ts`:** `dayNavLabel`, o resumo do dia futuro e o "adiantada de {dia}" quando `due_date` é depois de `resolved_date`.
- **`lib/hours.ts` e `Horas.tsx`:**
  - `periodOf` aceita deslocamento positivo até o fim da janela;
  - pede `forecast=1` no período atual e nos futuros;
  - aplica o visual de cada caso (atual, futuro, passado).
- **`Historico.tsx`:** mostra "adiantada de {dia}" na linha antecipada.

## Testes

- **Gerador da série:**
  - as linhas da tabela da alternada;
  - pendentes até hoje com a vez, como já é;
  - a antecipada só muda a vez quando a data dela chega;
  - Data Subjetiva: concreta e fantasmas, com e sem atraso;
  - fim da janela, inclusive na virada do mês.
- **Ações**, uma por linha da tabela "O que cada ação faz", nos três tipos. Em especial:
  - Data Fixa: antecipar, passar e pular uma data distante, com pendente hoje;
  - Data Subjetiva: antecipar no mesmo dia de uma resolução → `ErrNotPending`;
  - qualquer ação numa fantasma → `ErrNotPending`;
  - pular a concreta antes do dia leva a próxima para a data pulada + intervalo;
  - desfazer na Data Subjetiva apaga o passe da concreta que deixou de ser concreta;
  - a próxima da Data Subjetiva nunca cai numa data já resolvida.
- **`RefreshFuture`:**
  - o conjunto certo depois de cada ação;
  - grava antes de apagar;
  - não sobrescreve nem apaga registro com estado (feita gravada no meio do processo);
  - idempotente: rodar duas vezes dá o mesmo resultado;
  - uma falha não derruba a ação;
  - o job apaga as de tarefa excluída e as de data até hoje.
- **Horas:**
  - previsto com atrasada, passada, pulada, antecipada, fantasma e tarefa excluída;
  - período futuro só com previsto;
  - limite no fim da janela;
  - sem `forecast`, a resposta é a de hoje.
- **Mudar a regra** refaz as gravadas e descarta os passes futuros da regra antiga.
- **Rotas:** `/day` 200 e 400 (hoje ou antes, depois da janela, data inválida); `/hours` com `forecast`.
- **Front:**
  - navegar entre dias e os limites das setas;
  - fantasma sem ações e com o indicador;
  - antecipar pelo círculo, e a antecipada sumindo do dia previsto;
  - "adiantada de" na Home e no histórico;
  - Horas: avançar até o fim da janela e o visual de período atual, futuro e passado.

## Fora

Dias passados (o histórico cobre), calendário mensal e diferença entre os dois.

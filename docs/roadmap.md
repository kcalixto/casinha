# Roadmap: features depois do MVP

O MVP (features 1–8 de `docs/mvp.md`) está em produção. Este arquivo guarda as próximas features e os detalhes de implementação já discutidos com o dono, para serem executadas depois.

- A ordem do arquivo é a ordem sugerida de execução.
- Status: `planejada` → `em andamento` → `feita`.
- Quando um item fica pronto, as regras de negócio dele passam para o `CLAUDE.md` da raiz (como as do MVP), e aqui o item fica só com o status e o commit.
- O visual segue os tokens do `CLAUDE.md` da raiz. Item sem mockup usa os componentes que já existem.
- Todo item segue a metodologia do projeto: TDD estrito, checagens antes do commit, deploy em dev para validar.

---

## A1. A feita aparece no painel de quem fez

**Status:** planejada · **Tipo:** ajuste (pequeno, vem primeiro)

**Problema.** Quando a tarefa é de A e B marca que fez, a feita continua no painel de A ("Feita por B"). Ela devia aparecer no painel de B e sair do de A.

**Comportamento.**
- **A pendente continua no painel do responsável** (`assignee`).
- **A feita vai para o painel de quem fez** (`done_by`) e some do painel do responsável.
- **Quando quem fez não era o responsável**, a linha mostra de quem era: "Feita por você · 20 min · era de {nome}".
- Vale para as feitas de hoje e para as feitas antecipadas dos dias futuros (R1).
- O resumo e o progresso do topo contam por painel, já com essa regra.

**Implementação.**
- **Só no front.** Em `frontend/src/lib/today.ts`, `panelOf` agrupa as pendentes por `assignee` e as feitas por `done_by`. Os textos de resumo e progresso seguem o novo agrupamento.
- O back já manda `done_by` em cada item do `/today`.

**Testes.**
- `today.test.ts`: `panelOf` com uma feita por B de uma tarefa de A.
- `Home.test.tsx`: a linha aparece no painel de B, some do de A e mostra "era de".

---

## R1. Ver próximos dias

**Status:** planejada

**Problema.** A Home só mostra o dia de hoje. Não dá para ver o que vem depois nem adiantar uma tarefa.

**Decisões do dono.**
- **Navegação só de hoje para frente**, sem limite de dias à frente. Os dias passados já estão no histórico.
- **Na alternada**, a vez dos dias futuros é **projetada**, supondo que cada ocorrência é feita por quem está na vez.
- **Numa ocorrência futura valem todas as ações**: Feita (= antecipar), Pular esta vez, Passar para a outra pessoa e Ver/editar.

**Comportamento.**
- A Home ganha no topo uma navegação de dia em pílula, `‹ rótulo ›`.
  - O rótulo é "Hoje", "Amanhã" e depois "Sexta, 19/12".
  - `‹` fica desabilitada em Hoje. `›` não tem limite.
- **Num dia futuro, cada painel mostra o que está previsto para aquele dia e o que já foi feito antes da hora** (antecipado).
  - A faixa de atrasadas e a linha "Nada atrasado" só aparecem em Hoje.
- **Os avatares continuam trocando de painel.** Trocar de dia mantém o painel aberto.
- **O resumo do topo acompanha o dia** ("3 tarefas na sexta").

**Projeção das ocorrências futuras.**
- **Pela data prevista:** valem as datas da série naquele dia, depois de `settled_through`, que ainda não têm registro resolvido.
  - Uma ocorrência delegada aparece para o novo responsável.
  - Uma pulada some.
  - Uma feita antecipadamente aparece como feita, no painel de quem fez (A1).
- **A partir da conclusão:** a próxima ocorrência cai em `next_due`. Se `next_due` já passou, ela ainda está atrasada em Hoje, e a próxima projetada fica em hoje + intervalo. As seguintes vêm de intervalo em intervalo.
  - **Só a primeira ocorrência projetada aceita ações.** As outras aparecem como *previsão*, sem círculo e sem ⋯, porque a data delas depende de quando a anterior for feita.
- **Alternada:** percorre em ordem as ocorrências não resolvidas da série, começando por `t.Assignee`.
  - Cada ocorrência é de quem está na vez, ou do delegado, se ela foi passada.
  - A vez seguinte é do outro de quem faria aquela ocorrência.
  - Pulada não muda a vez.
  - Se alguém fizer fora da vez, a projeção se refaz sozinha, porque parte do estado atual da tarefa.

**Antecipar (concluir uma ocorrência futura).**
- **Funciona igual a concluir hoje:**
  - vale a duração média;
  - aparece o aviso com Ajustar e Desfazer;
  - a vez anda.
- **As horas contam no dia em que a tarefa foi feita** (`resolved_date` = hoje), não no dia previsto. Ela aparece nas feitas de hoje e, como feita, no dia previsto.
- **Pela data prevista:** as pendentes anteriores continuam pendentes e viram atrasadas no dia delas.
- **A partir da conclusão:** a próxima passa a contar a partir de hoje, como qualquer conclusão.
- **Pular e Passar** numa data futura valem só para aquela ocorrência, com as regras de hoje.
- **Desfazer uma antecipada** segue as regras atuais: se foi a última ação da tarefa, restaura tudo, inclusive a vez.

**Implementação: back.**
- **`GET /day/:date`**, no grupo `authed`:
  - `date` precisa ser hoje ou depois (400 para antes de hoje);
  - devolve o mesmo formato do `/today`, que continua existindo;
  - os itens ganham `forecast: true` nas previsões sem ação.
- **`Service.Day(ctx, date)`** em `internal/occurrences`:
  - reaproveita `Dates`, `FirstOnOrAfter`, `AddInterval` (`schedule.go`) e `assigneeOf`;
  - para as feitas do dia, lê os registros da série (`ListOccurrences`), porque `resolved_date` é o dia da conclusão, não o previsto.
- **`loadPending` aceita data futura que esteja na projeção.** Pela data prevista, qualquer data da série ainda aberta; a partir da conclusão, só a próxima. Fora disso, `ErrNotPending`.
- **`advance` não precisa mudar:** ele já para em hoje ao mover `settled_through`. O registro futuro fica gravado, e o cálculo de pendentes já o ignora quando a data chegar.
- **Nenhuma tabela ou índice novo.**

**Implementação: front.**
- **`Home.tsx`:** ganha o estado `day` e busca `/day/:date` fora de Hoje. As folhas e as ações são as mesmas; a linha de previsão não tem círculo nem ⋯.
- **`components/DayNav.tsx`:** a pílula `‹ rótulo ›` com os tokens do app. As setas têm 44 px, e a pílula usa o raio 999.
- **`lib/today.ts`:** ganha `dayNavLabel` e o resumo do dia futuro.

**Testes.**
- **Service:**
  - projeção pela data prevista: delegada, pulada, antecipada;
  - projeção a partir da conclusão: atrasada, previsões;
  - alternância projetada com delegada e pulada no meio;
  - antecipar e desfazer uma antecipada;
  - concluir uma data fora da projeção → `ErrNotPending`.
- **Rota:** 200 e 400 (antes de hoje, data inválida).
- **Home:** navegar entre dias, `‹` desabilitada em Hoje, previsão sem ações, antecipar pelo círculo.

**Fora.** Dias passados (o histórico cobre) e calendário mensal (fora do MVP).

---

## R2. Registrar tarefa feita (antecipar ou pontual)

**Status:** planejada · **Depende de:** R1 (antecipar)

**Problema.** Hoje só dá para marcar como feita uma pendente de hoje. Ficam de fora dois casos:
- fazer uma tarefa uma vez a mais, por um imprevisto;
- fazer algo específico que não está cadastrado, porque não se repete.

**Decisões do dono.**
- **A tarefa pontual é um registro avulso:** conta horas e aparece no histórico, mas não entra na lista de tarefas e não mexe na série de nenhuma tarefa.

**Comportamento.**
- **Entrada:** um botão flutuante "Registrar" na Home, como o "Nova tarefa" da aba Tarefas. Ele abre uma folha com duas opções.
  1. **Adiantei uma tarefa**
     - Lista as próximas ocorrências **de quem está logado** nos próximos 14 dias, da mais perto para a mais longe, com a data ("amanhã", "sexta, 19/12").
     - Escolher uma abre a folha "Quanto tempo levou?" já com a média e conclui pela regra de antecipar do R1.
  2. **Tarefa pontual**
     - **Nome:** sugere as tarefas cadastradas enquanto a pessoa digita. Escolher uma preenche a duração e o esforço, que continuam editáveis.
     - **Duração:** de 5 em 5 min, com valor manual, de 1 a 240.
     - **Esforço:** os mesmos níveis do cadastro de tarefa.
     - **Quem fez:** os dois avatares, com quem está logado já marcado.
     - Salvar fecha a folha e mostra o aviso "{título}: contou N min", com Desfazer.
- **A pontual aparece como uma feita comum:**
  - nas feitas do dia, no painel de quem fez (A1);
  - no histórico;
  - nas horas.
  - Tem ⋯ com **Ajustar tempo** e **Desfazer**. Desfazer apaga o registro.
- **Registrar não dispara web push.** O aviso continua só para tarefa nova cadastrada.

**Dados.** A pontual é uma ocorrência feita na tabela de ocorrências, sem tarefa:
- **Chave:** `task_id = "extra:<uuid>"` e `due_date` = hoje.
- **Estado:** `status = done` e `kind = done`. Com o `kind`, ela entra no `history-index` e, portanto, no histórico e nas horas, sem mudança nessas leituras.
- **Conteúdo:**
  - `title`, `effort` e `duration`;
  - `done_by` e `assignee = done_by`;
  - os `resolved_*`, com `resolved_by` = quem registrou.
- Não tem `prev`: desfazer é apagar.

**Implementação: back.**
- **`POST /extras`**, no grupo `authed`, recebe `{title, duration, effort, done_by}`. Valida:
  - o título com as mesmas regras de `tasks.Input`;
  - a duração com `validDuration`;
  - o esforço no enum;
  - `done_by` entre os aliases.
- **`Store` ganha `PutExtra`, `UpdateExtra` e `DeleteExtra`:** escritas simples, sem transação com a tarefa, com condição `attribute_exists` na atualização e na exclusão.
- **`Undo` e `AdjustDuration` desviam para elas** quando o `task_id` começa com `extra:`.
- **`Today` e `Day` incluem as extras resolvidas no dia.** Hoje elas seriam descartadas, porque a tarefa não está na lista. O histórico as marca com `task_active = true`.
- **`GET /upcoming?days=14`:** as próximas ocorrências com ação de quem está logado, sem previsões, dia a dia via `Service.Day`.
- **IAM:** nenhuma permissão nova. A tabela de ocorrências já tem `PutItem` e `DeleteItem`, e a atualização usa `PutItem` com condição.

**Implementação: front.**
- **`components/RegistrarSheet.tsx`:** as duas opções. A pontual pode ser um passo da folha ou uma tela própria (`pages/RegistrarPontual.tsx`); a escolha fica para a execução, olhando o espaço em tela.
- **Reaproveita:**
  - `FeitaSheet`;
  - o stepper de duração e o seletor de esforço de `TarefaForm.tsx`, extraídos para componentes;
  - o `Avatar`;
  - o `useClosable`.
- **Na Home e no histórico**, a linha da pontual é igual à de uma feita.

**Testes.**
- **Service:**
  - criar, desfazer e ajustar uma extra;
  - a extra aparece nas feitas do dia, no histórico e nas horas;
  - validações;
  - `upcoming` só traz ocorrências de quem está logado e nenhuma previsão.
- **Rotas:** 201 ou 204, 400, 401.
- **Front:**
  - os dois caminhos da folha;
  - a sugestão de tarefa preenche duração e esforço;
  - "Quem fez" vem marcado em quem está logado;
  - desfazer pelo aviso.

**Fora.** Editar o nome de uma pontual depois de criada (desfaça e registre de novo) e transformar uma pontual em tarefa recorrente.

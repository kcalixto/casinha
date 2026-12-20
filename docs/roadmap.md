# Roadmap: features depois do MVP

O MVP (features 1–8 de `docs/mvp.md`) está em produção. Este arquivo guarda as próximas features e os detalhes de implementação já discutidos com o dono, para serem executadas depois.

- A ordem do arquivo é a ordem sugerida de execução.
- Status: `planejada` → `em andamento` → `feita`.
- Quando um item fica pronto, as regras de negócio dele passam para o `CLAUDE.md` da raiz (como as do MVP), e aqui o item fica só com o status e o commit.
- O visual segue os tokens do `CLAUDE.md` da raiz. Item sem mockup usa os componentes que já existem.
- Todo item segue a metodologia do projeto: TDD estrito, checagens antes do commit, deploy em dev para validar.

---

## 1. A feita aparece no painel de quem fez

**Status:** planejada · **Tipo:** ajuste (pequeno, vem primeiro)

**Problema.** Quando a tarefa é de A e B marca que fez, a feita aparece só no painel de A ("Feita por B"). No painel de B, que fez o trabalho, ela não aparece.

**Decisões do dono.**
- **A feita aparece nos dois painéis:** no do responsável e no de quem fez.
- **O responsável é o da ocorrência,** já com o Passar. Se A passou para B e A fez mesmo assim, a tarefa era de B.
- **O progresso do topo conta só no painel do responsável.**

**Comportamento.**
- **A pendente continua só no painel do responsável** (`assignee`).
- **A feita aparece no painel do responsável** e, quando quem fez (`done_by`) é outra pessoa, **também no painel de quem fez**.
- **Texto e avatar da linha feita**, quando quem fez não é o responsável:
  - **No painel do responsável:** "Feita por {quem fez} · 20 min", com o avatar de quem fez (como hoje).
  - **No painel de quem fez:** "Feita por {quem fez} · 20 min · era de {responsável}", com o avatar do responsável.
  - Quem está olhando vira "você" ou "sua". Exemplo, numa tarefa de A feita por B:
    - A, no próprio painel: "Feita por UserB · 20 min".
    - A, no painel de B: "Feita por UserB · 20 min · era sua".
    - B, no próprio painel: "Feita por você · 20 min · era de UserA".
  - Quando quem fez é o responsável, a linha fica como hoje.
- **Progresso e resumo** ("1 de 3 feitas"):
  - contam a feita só no painel do responsável;
  - no painel de quem fez, ela aparece entre as feitas sem mudar a conta.
- **As duas linhas têm o mesmo ⋯** (Ajustar tempo, Desfazer). Desfazer em qualquer uma tira a feita dos dois painéis, e a pendente volta ao painel do responsável.
- Vale para as feitas do dia.

**Implementação.**
- **Só no front.** O back já manda `assignee` e `done_by` em cada item do `/today`.
- **`frontend/src/lib/today.ts`:**
  - `panelOf` agrupa as pendentes por `assignee`;
  - as feitas entram por `assignee` e também por `done_by`, quando for outra pessoa;
  - `Panel` separa as feitas que contam no progresso (as do responsável) das que só aparecem ali (as de quem fez).
- **`components/DoneBy.tsx`:** recebe o dono do painel e escolhe o avatar e o "era de {nome}" / "era sua".

**Testes.**
- **`today.test.ts`:**
  - `panelOf` com uma feita por B de uma tarefa de A: ela está nos dois painéis e conta só no de A;
  - `progressLabel` no painel de B não conta essa feita.
- **`DoneBy.test.tsx` / `Home.test.tsx`:**
  - os três textos do exemplo;
  - o avatar certo em cada painel;
  - a tarefa passada para B e feita por A diz "era de UserB".

---

## 2. Registrar tarefa imprevista

**Status:** planejada · **Depende de:** 1 (a feita no painel de quem fez)

**Problema.** Alguém fez algo que não está cadastrado, porque não se repete (um imprevisto). Hoje esse tempo não conta em lugar nenhum.

**Decisões do dono.**
- **A imprevista é um registro avulso:**
  - conta horas e aparece no histórico;
  - não entra na lista de tarefas;
  - não mexe na série de nenhuma tarefa.
- **Adiantar uma tarefa cadastrada não faz parte deste item.**
- **Data:** hoje ou um dia passado, nunca futura. Não há limite para trás.
- **Nome:** sugere as tarefas cadastradas enquanto a pessoa digita. Escolher uma preenche a duração e o esforço, que continuam editáveis.
- **"Quem fez" vem marcado com o dono do painel aberto.**
- **Registrar pela outra pessoa não avisa ninguém** (sem web push).
- **A imprevista fica marcada:**
  - no banco, com o atributo `unplanned`;
  - no app, com o selo "Imprevista".
  - Assim dá para encontrá-las depois e, no futuro, transformar uma imprevista em tarefa recorrente.

**Comportamento.**
- **Entrada:** um botão flutuante "Imprevista" na Home, nos dois painéis, no estilo do "Nova tarefa" da aba Tarefas. Ele abre a folha "Tarefa imprevista" com:
  - **Nome:** com as sugestões das tarefas cadastradas.
  - **Data:** vem com hoje, pelo seletor nativo (`.date-pick-input`), com máximo em hoje.
  - **Duração:** de 5 em 5 min, com valor manual, de 1 a 240. Começa em 20 min, como no "Nova tarefa".
  - **Esforço:** os mesmos níveis do cadastro de tarefa. Começa em Leve.
  - **Quem fez:** os dois avatares, com o dono do painel aberto já marcado.
- **Salvar** fecha a folha e mostra o aviso com Desfazer. O aviso diz o dia quando a data não é hoje, porque uma imprevista de outro dia não aparece na Home e o aviso é a única confirmação da data:
  - hoje: "{título}: contou N min";
  - ontem: "{título}: contou N min ontem";
  - mais antiga: "{título}: contou N min em 15/12".
- **O selo "Imprevista"** é uma pílula pequena ao lado do nome: texto de detalhe (13/600), fundo neutro, raio 999. É igual na Home e no histórico.
- **A imprevista aparece como uma feita comum, com o selo:**
  - **se a data é hoje:** nas feitas do dia, no painel de quem fez (é ela a responsável, então conta no progresso);
  - **no histórico:** no dia escolhido. O filtro do histórico ganha a opção "Imprevistas" (Todos · {A} · {B} · Imprevistas), que mostra só elas, das duas pessoas;
  - **nas horas:** na data escolhida.
  - Tem ⋯ com **Ajustar tempo** e **Desfazer**. Desfazer apaga o registro.

**Dados.** A imprevista é uma ocorrência feita na tabela de ocorrências, sem tarefa:
- **Chave:** `task_id = "unplanned:<uuid>"` e `due_date` = data escolhida.
- **Marca:** `unplanned = true`, um atributo novo que só as imprevistas têm.
- **Estado:** `status = done` e `kind = done`. Com o `kind`, ela entra no `history-index` e, portanto, no histórico e nas horas, sem mudar essas leituras.
- **Conteúdo:**
  - `title`, `effort` e `duration`;
  - `done_by` e `assignee = done_by`;
  - `resolved_by` = quem registrou;
  - `resolved_date` = data escolhida;
  - `resolved_at` = data escolhida com a hora do registro, para cair no dia certo do histórico.
- **Não tem `prev`:** desfazer é apagar.

**Implementação: back.**
- **`POST /unplanned`**, no grupo `authed`, recebe `{title, date, duration, effort, done_by}`. Valida:
  - o título com as mesmas regras de `tasks.Input`;
  - `date` como `YYYY-MM-DD`, no máximo hoje (America/Sao_Paulo);
  - a duração com `validDuration` (1–240);
  - o esforço no enum;
  - `done_by` entre os aliases.
- **`Store` ganha `PutUnplanned`, `UpdateUnplanned` e `DeleteUnplanned`:** escritas simples, sem transação com a tarefa, com condição `attribute_exists` na atualização e na exclusão.
- **`Undo` e `AdjustDuration` desviam para elas** quando a ocorrência é `unplanned`. `Complete`, `Skip` e `Delegate` dão 404 para elas.
- **`Today` inclui as imprevistas resolvidas hoje.** Hoje elas seriam descartadas, porque não têm tarefa.
- **`Item` e `HistoryItem` ganham `unplanned: true`.** No histórico, a imprevista tem ações (`task_active = true`).
- **`GET /history?unplanned=1`:** `ListHistory` ganha o filtro `unplanned = true` no `history-index`, no lugar do filtro por pessoa. Com filtro, uma página do DynamoDB pode voltar com menos itens ou nenhum: a leitura continua até completar o `limit` ou acabar o índice, para o carregamento ao rolar não travar.
- **`Hours` não muda.**
- **IAM:** nenhuma permissão nova. A tabela de ocorrências já tem `PutItem` e `DeleteItem`, e a atualização usa `PutItem` com condição.

**Implementação: front.**
- **`components/ImprevistaSheet.tsx`:** a folha de cadastro.
- **Reaproveita:**
  - `Sheet` e `useClosable`;
  - o `Avatar`;
  - o stepper de duração e o seletor de esforço de `TarefaForm.tsx`, extraídos para componentes, com o máximo por parâmetro (120 no cadastro de tarefa, 240 aqui).
- **Na Home e no histórico**, a linha da imprevista é a de uma feita, mais o selo "Imprevista".
- **`Historico.tsx`:** o segmento "Imprevistas" no filtro.
- **Ajustar tempo** abre o `FeitaSheet` com o tempo registrado, sem falar de "média".

**Testes.**
- **Service:**
  - criar, desfazer e ajustar uma imprevista;
  - ela aparece nas feitas de hoje, no histórico e nas horas da data escolhida;
  - uma de ontem não aparece no `Today`;
  - validações: data futura, data inválida, duração, esforço, `done_by`;
  - `Complete`, `Skip` e `Delegate` dão 404.
- **Rotas:** 201 ou 204, 400, 401.
- **Front:**
  - a sugestão de tarefa preenche duração e esforço;
  - "Quem fez" vem marcado com o dono do painel aberto;
  - a data não aceita o futuro;
  - o selo "Imprevista" na Home e no histórico;
  - o filtro "Imprevistas" do histórico (front e `ListHistory`, inclusive com páginas vazias no meio);
  - valores iniciais de 20 min e Leve;
  - o aviso com "ontem" e com a data, para uma imprevista que não é de hoje;
  - desfazer pelo aviso.

**Fora.**
- Editar o nome ou a data depois de criada: desfaça e registre de novo.
- Transformar uma imprevista em tarefa recorrente. A marca `unplanned` prepara para isso.

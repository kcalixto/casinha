# 04 · Imprevista pendente

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
A imprevista vira um afazer avulso: nasce pendente, é concluída como as outras e só some quando alguém a exclui.

Veio como ajuste, mas é feature: muda o dado gravado, a API e o cadastro.

## O que o dono decidiu
- Pedido de 30/12/2026, ajustes 1 e 2: ao desfazer, "o comportamento esperado é que a tarefa imprevista continue lá e precise ser deletada manualmente para sumir"; ao criar, "deve sair automaticamente como 'pendente' e não como 'feita'".
- Rodada 1: data **"Hoje ou futura"**. Passou do dia sem ser feita, vai para as atrasadas. O que foi feito ontem entra com a data de hoje.

## Escopo
- **Cadastro:** a mesma folha, com "Quem faz" no lugar de "Quem fez" e data de hoje até o fim da janela de projeção. Quem faz começa no dono do painel aberto; a data, no dia aberto na tela (recomendação).
- **Pendente:** aparece no dia escolhido, no painel de quem faz, com o selo "Imprevista". Atrasada, fica na faixa de atrasadas até ser feita ou excluída.
- **Ações da pendente:** Feita (pelo círculo ou pela folha), Passar e Excluir.
- **Feita:** igual às outras: fez quem tocou, conta no dia em que foi feita, aviso com Ajustar e Desfazer. Feita antes da data, mostra "adiantada de…".
- **Desfazer**, na Hoje e no Histórico: volta a ficar pendente, na data e com a pessoa de antes.
- **Excluir**, na pendente e na feita, na Hoje e no Histórico: pede confirmação e apaga de vez. A feita excluída deixa de contar horas.

## Fora do escopo
- **Editar a imprevista:** excluir e criar de novo resolve (recomendação).
- **Pular:** sem próxima vez, pular seria o mesmo que excluir (recomendação).
- **Avisar a outra pessoa:** continua sem web push, como hoje (recomendação). Pesa mais agora, porque dá para criar um afazer para ela.
- **Mudar as antigas:** as já registradas continuam feitas.

## Notas pelas regras
- "Concluir faz de quem tocou o executor": deixa de dar para registrar uma imprevista já feita em nome da outra pessoa.
- Previsto das Horas: a imprevista em aberto entra, pela duração dela e para quem faz.
- "1 de 3 feitas" conta a imprevista como qualquer tarefa do dia.
- Categoria, "excluir só vazia": a contagem e o "Mover tudo para…" incluem as pendentes.
- Continua fora da aba Tarefas e sem mexer em série nenhuma. A folha de ações não mostra "Ver e editar tarefa": não há tarefa.
- O aviso de criação perde o Desfazer: desfazer não apaga mais.

## Textos novos da interface (para aprovar)
- Cadastro: "Algo que não está na lista. Fica pendente até alguém fazer." · "Quanto tempo leva" · "Quem faz" · botão "Adicionar" ("Adicionando…")
- Erros: "A data não pode ser no passado." · "A data vai até 31/03/2027." · "Escolha quem faz."
- Aviso ao criar: "{título}: pendente para hoje" · "para amanhã" · "para 05/01"
- Folha: Feita com o apoio "Conta 20 min" · "Excluir imprevista", com o apoio "Apaga de vez"
- Confirmação: "Excluir esta imprevista? Não dá para desfazer."
- Aviso ao excluir: "{título}: excluída"

## Contrato da API
| Método e rota | Entrada | Saída | Erros |
|---|---|---|---|
| `POST /unplanned` | `{title, date, duration, effort, assignee, category_id}` (`assignee` no lugar de `done_by`) | 201 `{occurrence}` pendente | 400 com `fields` |
| `POST /occurrences/:taskId/:due/complete`, `/delegate`, `/undo` e `PATCH` | como hoje, agora também para a imprevista | 200 `{occurrence}` | 404 não existe · 409 estado errado |
| `DELETE /occurrences/:taskId/:due` (nova) | `?status=pending` ou `done`: o que estava na tela | 204 | 404 não existe ou não é imprevista · 409 mudou desde então |
| `GET /today`, `GET /day/:date` | | a pendente vem com `unplanned: true` e `actions: ["complete", "delegate", "delete"]` | |

## Dados
Tabela `casinha-tb-occurrences`, sem tabela, índice ou permissão novos.
- **Pendente:** `status = pending`, `unplanned`, `assignee`, `title`, `effort`, `category_id` e `expected_duration` (campo novo).
- **Listar as pendentes:** entram no `history-index` com `kind = open` e `resolved_at` = data prevista, porque o índice exige o campo; ele não sai no JSON. O histórico só lê `kind = done`.
- **Feita:** `kind = done`, `done_by`, `duration` e `resolved_*`, como hoje. Desfazer volta ao formato da pendente; nas antigas, sem `expected_duration`, vale a `duration`.
- **Escritas condicionais ao estado lido** (status, de quem é, tempo e categoria): dois toques ao mesmo tempo dão 409, não duas feitas.
- Os índices atualizam com um pequeno atraso: se a mesma imprevista vier pendente e feita, vale a feita. Logo depois de criar, concluir ou desfazer, a linha pode levar uma carga a mais para aparecer ou sair.

## Critérios de aceite
Hoje = quarta, 16/12/2026; janela até 31/03/2027.
- [x] Criar "Lavar o tapete", 40 min, para hoje e `user-a`: aparece pendente no painel de `user-a` com as três ações. O histórico e o feito de `user-a` não mudam; o previsto de `user-a` no mês sobe 40 min.
- [x] Criar para 19/12: não aparece na Hoje de 16/12, aparece em "Sábado, 19/12". No dia 20, está nas atrasadas como "ontem".
- [x] Data 15/12 → 400 "A data não pode ser no passado."; 01/04/2027 → 400 "A data vai até 31/03/2027."
- [x] `user-b` conclui a de `user-a`: 40 min para `user-b`, no dia; aparece nos dois painéis, como as outras feitas para a outra pessoa.
- [x] Desfazer essa feita, pela Hoje ou pelo Histórico: volta pendente em 16/12 com `user-a`, e os 40 min saem de `user-b`.
- [x] Passar: vai para o painel de `user-b`; passar de novo devolve.
- [x] Excluir a pendente: some da Hoje. Excluir a feita: some do histórico e das horas. Cancelar a confirmação não chama a rota.
- [x] Concluir em 16/12 a de 19/12: conta em 16/12, mostra "adiantada de sábado, 19/12" e some do dia 19.
- [x] Antiga, feita em 10/12 com 30 min: desfazer em 16/12 a põe nas atrasadas de 10/12, com 30 min.
- [x] Categoria usada só por uma imprevista pendente: `in_use` = 1 e a exclusão é recusada; "Mover tudo para…" leva a pendente.
- [x] Concluir duas vezes ao mesmo tempo: a segunda recebe 409.
- [x] `skip` numa imprevista continua recusado (404, como hoje); `DELETE` numa ocorrência de tarefa → 404.
- [x] Criar, inclusive para a outra pessoa, não dispara web push.

## Plano de testes (TDD)
1. `occurrences/unplanned_test.go`: criação pendente, limites da data, dono.
2. `unplanned_test.go`: aparece hoje, no dia futuro e atrasada.
3. `unplanned_test.go`: feita, antecipada, desfazer (nova e antiga), passar, excluir, conflito.
4. `dynamo_test.go`: `kind = open`, consulta por data, condições de escrita.
5. `hours_test.go` e categoria: previsto, contagem e mover com pendentes.
6. `httpapi/unplanned_test.go`: contrato, `DELETE`, `skip`, sem push.
7. Front: `unplanned.test.ts`, `ImprevistaSheet.test.tsx`, `Home.test.tsx`, `Historico.test.tsx`.

## Decisões na implementação
O dono não viu estas antes:
- Passar uma imprevista não tem o apoio "Só esta vez.": não há próxima vez.
- Concluir avisa "Contou 40 min", sem "(a média)", e Ajustar parte desse tempo: a imprevista não tem média.
- Se o cadastro falha, o texto é "Não deu para adicionar. Tente de novo.".
- Se a outra pessoa mudou a imprevista antes (desfazer uma já pendente, ajustar uma já desfeita), a rota dá 409, e o app avisa "Não deu certo. Tente de novo." e recarrega.
- Excluir segue a mesma regra: numa tela velha, excluir a pendente que a outra pessoa já concluiu não apaga a feita nem as horas dela.
- Ao voltar para o app, a Hoje recarrega; se o dia virou, volta para Hoje. Com o app aberto desde ontem, o "Hoje" do cadastro era ontem, e a data era recusada.
- "Mover tudo para…" relê cada imprevista antes de gravar: a lista vem do índice, que atrasa, e gravar a cópia dele desfaria uma conclusão recente.
- O app ainda aberto na versão antiga não consegue cadastrar imprevista até recarregar: ele manda `done_by`, e a rota agora exige `assignee`.
- A alça da folha sumia quando o conteúdo passava da altura da tela; o texto novo do cadastro mostrou o defeito, e ele foi corrigido.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev: criar para hoje e para amanhã, concluir, desfazer pelo Histórico, passar e excluir.

## Perguntas em aberto
Nenhuma.

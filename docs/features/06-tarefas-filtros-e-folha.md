# 06 · Tarefas: filtros e próxima ocorrência

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
Achar uma tarefa por categoria, repetição e tipo, e ver quando é a próxima vez dela sem entrar na edição.

## O que o dono decidiu
- Pedido de 30/12/2026, feature 3: filtro de categoria "que abre um modal com todas as categorias, ao invés de deixá-las apresentando como estão atualmente"; filtro de "Repetição" com "Data prevista" e "À partir de quando feita"; filtro de "Tipo" com "Fixa" e "Alternada", pelo campo "Quem faz".
- Feature 4: ao clicar numa tarefa, um modal com "Editar Tarefa", que leva à edição, e o texto "Próxima ocorrência 01/01 vez (user)".
- Rodada 1: **"Várias"** categorias ao mesmo tempo.

## Escopo
- **Três chips** no lugar da fila de categorias: Categoria · Repetição · Tipo. Os três somam.
  - Categoria: a folha da spec 05.
  - Repetição (Todas · Data prevista · A partir de quando feita) e Tipo (Todos · Fixa · Alternada): uma opção só, numa folha curta; tocar já aplica (recomendação).
- O subtítulo passa a "3 de 8 tarefas" quando há filtro.
- **Folha da tarefa:** tocar na linha abre o título, o detalhe da linha, a próxima ocorrência e o botão "Editar tarefa".
- **Próxima ocorrência:** a primeira em aberto de hoje em diante, com a pessoa dela. Conta a de hoje se ainda está pendente, respeita a que foi passada e ignora a feita e a pulada.

## Fora do escopo
- Filtrar por frequência (diária, semanal…): não foi pedido.
- Lembrar os filtros ao voltar da edição: hoje já se perdem.
- Feita, Passar e Pular nesta folha: moram na Hoje.

## Notas pelas regras
- No formulário, "Repetição" é a seção inteira, com a frequência. O filtro olha só "Pela data prevista" ou "A partir de quando foi feita".
- "À partir" sai sem crase, como já está no formulário.
- "A partir de quando feita" com a ocorrência atrasada: a data seguinte só existe quando ela for resolvida, então a folha mostra a atrasada.
- Tarefa anual pode cair depois do fim da janela: a data sai da regra, com o ano.
- A folha usa o nome mesmo para quem está logado, como a folha de ações já faz ("vez de Ana").

## Textos novos da interface (para aprovar)
- Chips e opções: "Categoria" · "Repetição" · "Tipo" · "Todas" · "Todos" · "Data prevista" · "A partir de quando feita" · "Fixa" · "Alternada"
- Subtítulo: "3 de 8 tarefas"
- Vazio: "Nenhuma tarefa com esses filtros." e "Limpar filtros"
- Folha: "Próxima ocorrência: sexta, 01/01 · vez de Ana" ("hoje" e "amanhã" quando for o caso; "terça, 10/08/2027" fora da janela) · "Atrasada desde segunda, 14/12 · vez de Ana" · "Editar tarefa"
- Erro: "Não deu para ver a próxima ocorrência."

## Contrato da API
| Método e rota | Entrada | Saída | Erros |
|---|---|---|---|
| `GET /tasks/:id/next` (nova) | | 200 `{"due_date": "2027-01-01", "assignee": "user-a", "overdue": false}` | 404 tarefa não existe ou foi excluída |

Rota própria, chamada ao abrir a folha: calcular a próxima de todas na lista custaria uma leitura por tarefa a cada abertura da aba.

## Critérios de aceite
Back, hoje = 16/12/2026. Tarefa diária pela data prevista, alternada, desde 16/12, na vez de `user-a`:
- [x] Nada feito: 16/12, `user-a`.
- [x] Feita hoje por `user-a`: 17/12, `user-b`.
- [x] Depois disso, a de 17/12 passada: 17/12, `user-a`. Pulada em vez de passada: 18/12, `user-b`.

Outras tarefas:
- [x] Diária desde 15/12, com a de 15/12 atrasada e a de hoje em aberto: 16/12, `overdue: false`.
- [x] A partir da conclusão, com a de 14/12 em aberto: 14/12, `overdue: true`.
- [x] Anual em 10/08: 10/08/2027.
- [x] Excluída: 404.

Front, com quatro tarefas: Lavar a louça (Cozinha, data prevista, alternada), Regar as plantas (sem categoria, data prevista, fixa), Trocar o filtro (Cozinha, a partir de quando feita, fixa) e Lavar roupa (Lavanderia, a partir de quando feita, alternada).
- [x] Tipo "Fixa" mostra Regar as plantas e Trocar o filtro, com "2 de 4 tarefas". Somando "A partir de quando feita", só Trocar o filtro.
- [x] Categorias Cozinha e Lavanderia mostram três.
- [x] Cozinha, Data prevista e Fixa: "Nenhuma tarefa com esses filtros."; "Limpar filtros" volta às quatro.
- [x] A folha de categorias mostra também as que não têm tarefa.
- [x] Tocar em "Lavar a louça" abre a folha e chama `GET /tasks/t1/next`; "Editar tarefa" leva a `/tarefas/t1`.
- [x] Enquanto carrega, a linha da próxima é um skeleton. Se falhar, mostra o erro e "Editar tarefa" continua funcionando.

## Decisões na implementação
- O chip mostra a opção que vale ("Fixa"), com contorno escuro: dá para ler o filtro sem abrir a folha. O leitor de tela ouve "Tipo: Fixa".
- As folhas de Repetição e Tipo usam os cartões de opção do formulário da tarefa, com o nome do filtro como título. A de categoria continua "Filtrar por categoria", da spec 05.
- A próxima ocorrência sai em duas linhas ("Próxima ocorrência:" em cima, "sexta, 01/01 · vez de Ana" embaixo), com a altura já reservada: em uma linha, a data com ano quebrava no meio e a folha pulava ao carregar.
- A atrasada usa as cores das atrasadas da Hoje.
- "vez de" vale também para a fixa, como nos textos aprovados. Sem o nome da pessoa (usuários não carregaram), sai só a data.
- Numa alternada com atrasada, a pessoa da folha pode ser diferente do avatar "vez" da linha: a linha mostra de quem é a vez hoje; a folha, de quem é a próxima data, igual à Hoje.
- O subtítulo é anunciado quando o filtro muda: o foco volta para o chip, longe da lista. "Limpar filtros" some ao ser tocado, então leva o foco para os chips.
- Tarefa com uma categoria que o app não conhece conta como "Sem categoria", como na linha dela.
- A folha tem "Fechar", como as outras do app.
- **Defeito antigo, corrigido aqui:** mudar a repetição de uma tarefa "a partir de quando feita" no dia em que ela foi feita ou pulada fazia a tarefa sumir da Hoje para sempre, e a folha dava erro. A contagem recomeçava em hoje, que já estava resolvido. Agora a próxima vai para o primeiro dia livre (amanhã), pela regra que já valia para as outras contas. As que já tinham sumido voltam como atrasadas.
- **Defeito antigo, corrigido aqui:** abrir uma folha enquanto outra descia devolvia o foco do teclado para trás da folha aberta.
- Sem correção: se a outra pessoa conclui a tarefa no mesmo instante em que a folha abre, pode aparecer a data anterior. Abrir de novo mostra a certa.
- Os chips ganharam 8 px de distância da lista, na aba Tarefas e no Histórico: com três deles, encostavam nela.

## Plano de testes (TDD)
1. `occurrences/next_test.go`: os casos do back, um teste por critério.
2. `httpapi/tasks_test.go`: contrato e 404.
3. Front: teste das regras de filtro e do texto da próxima, em `lib/`.
4. `Tarefas.test.tsx`: chips, subtítulo, vazio, folha, carregando e erro. Os testes da fila de categorias saem.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev: os três filtros juntos e a folha de uma tarefa atrasada, de uma alternada e de uma anual.

## Perguntas em aberto
Nenhuma.

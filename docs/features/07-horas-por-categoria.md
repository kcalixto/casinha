# 07 · Horas: pizza, filtros e progresso do mês

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
Ver em que o tempo do mês foi gasto, por categoria e por pessoa, e quanto do esperado cada um já fez.

## O que o dono decidiu
- Pedido de 30/12/2026, feature 2: pizza com o tempo por categoria; filtros de pessoa e de categoria; tocar numa categoria abre um modal com as tarefas dela "com os filtros aplicados"; seletor de mês, começando neste mês; no rodapé, o tempo gasto de cada um contra o esperado, com barra de porcentagem.
- Rodada 1:
  - Semana ou Mês: **"Some: só mês"**, com as setas ‹ Dezembro de 2026 › e uma grade de meses ao tocar no nome.
  - Categorias: **"Várias"**.
  - Rodapé: **"Uma por pessoa"**, cada um contra o próprio esperado.

## Escopo
De cima para baixo:
1. **Mês:** as setas e o nome do mês. Tocar no nome abre a grade dos 12 meses, com setas de ano. Vai até o 3º mês depois do atual; os seguintes ficam desabilitados.
2. **Filtros:** pessoa (Todos · Ana · Bruno) e o chip Categoria (a folha da spec 05). Valem para tudo o que está abaixo e não fazem busca nova.
3. **Pizza:** uma fatia por categoria, na cor dela, da maior para a menor, e o total do que está filtrado. "Sem categoria" em cinza.
4. **Lista das categorias**, logo abaixo: ladrilho, nome, tempo e porcentagem. Tocar na linha faz o mesmo que tocar na fatia.
5. **Folha da categoria:** uma linha por tarefa, com quantas vezes e quanto tempo, da maior para a menor (recomendação: um dia por linha repetiria "Lavar a louça" 15 vezes). A imprevista leva o selo.
6. **Rodapé:** por pessoa, a porcentagem, "4h 50min de 7h" e a barra na cor dela. Substitui os dois cartões grandes de hoje.

O que conta em cada mês:

| Mês | Pizza, lista e folha | Rodapé |
|---|---|---|
| Atual | o feito | feito de esperado, com barra |
| Futuro | o previsto, escrito "previsto" | 0% do previsto |
| Passado | o feito | só o feito, sem barra (recomendação) |

Esperado = feito + em aberto até o fim do mês, a mesma conta do "previsto no mês" de hoje. No passado não sobra nada em aberto: a barra daria sempre 100%.

## Fora do escopo
- Ver por semana: o dono tirou.
- Diferença entre as duas pessoas: a regra continua.
- Biblioteca de gráfico: a pizza é um SVG pequeno, e o app não tem nenhuma.

## Notas pelas regras
- "Horas: só o total de cada pessoa por semana ou mês" deixa de valer. Na entrega, a regra nova entra no `CLAUDE.md` e no item 6 do `docs/mvp.md`; `telas/Horas.dc.html` deixa de ser a referência desta tela.
- "A tarefa mostra sempre a categoria atual dela": a pizza de um mês passado muda se a tarefa mudar de categoria.
- A cor da categoria sai de uma lista de 12, pode se repetir, e azul, índigo e roxo quase não se distinguem. Por isso as fatias têm um vão de 2 px, o ícone da categoria quando cabe, e a lista embaixo com o nome.
- A lista é também o caminho do teclado, do leitor de tela e das fatias finas demais para o dedo.
- Feita de tarefa excluída conta; pulada e desfeita, não.

## Textos novos da interface (para aprovar)
- Seções: "Por categoria" · "Previsto por categoria" (mês futuro) · "Feito e esperado" · "Feito" (mês passado)
- Rodapé: "69%" · "4h 50min de 7h" · sem nada feito nem em aberto, "Nada previsto"
- Grade: "Escolher o mês"
- Folha: "Dezembro de 2026 · Ana · 3h 20min" (sem o nome em Todos) · "15 vezes" · "1 vez"
- Vazios: "Nada feito neste mês." · "Nada previsto neste mês." · "Nada com esses filtros."
- Nota do fim: "Soma o tempo de cada tarefa feita. Tarefas puladas não contam. O esperado inclui a duração média das que estão em aberto até o fim do mês." (a última frase some no mês passado)

## Contrato da API
| Método e rota | Entrada | Saída | Erros |
|---|---|---|---|
| `GET /hours` | como hoje (`from`, `to`, `forecast=1`) | mantém `totals` e ganha `entries` | como hoje |

`entries`: uma por pessoa e tarefa, `{user, task_id, title, category_id, unplanned, minutes, count, forecast_minutes, forecast_count}`. O título e a categoria são os atuais da tarefa. O front filtra e soma sem buscar de novo.

## Critérios de aceite
Dezembro de 2026, hoje = 16/12:

| Quem | Tarefa | Categoria | Feito | Em aberto |
|---|---|---|---|---|
| Ana | Lavar a louça | Cozinha | 10 vezes, 200 min | 5 vezes, 100 min |
| Ana | Estender a roupa | Lavanderia | 3 vezes, 90 min | 1 vez, 30 min |
| Bruno | Lavar a louça | Cozinha | 5 vezes, 100 min | 1 vez, 20 min |
| Bruno | Lavar o tapete (imprevista) | Lavanderia | 1 vez, 40 min | |
| Bruno | Estender a roupa | Lavanderia | | 2 vezes, 60 min |

- [x] A tela abre em "Dezembro de 2026", Todos, sem categoria marcada, e não existe mais "Semana".
- [x] Todos: total 7h 10min; Cozinha 5h (70%), Lavanderia 2h 10min (30%). Rodapé: Ana 69%, 4h 50min de 7h; Bruno 64%, 2h 20min de 3h 40min.
- [x] Ana: Cozinha 3h 20min (69%), Lavanderia 1h 30min (31%); rodapé só com Ana.
- [x] Cozinha: uma fatia só, círculo inteiro; Ana 67%, 3h 20min de 5h; Bruno 83%, 1h 40min de 2h.
- [x] Tocar na fatia ou na linha da Cozinha abre "Lavar a louça · 15 vezes · 5h". Na Lavanderia: "Estender a roupa · 3 vezes · 1h 30min" e "Lavar o tapete · 1 vez · 40min", com o selo.
- [x] Com o filtro em Ana, a folha da Lavanderia não mostra "Lavar o tapete".
- [x] Mudar pessoa ou categoria não chama a API; mudar o mês chama uma vez.
- [x] Novembro: sem esperado e sem barra. Janeiro: pizza do previsto e barras em 0%. A seta para em março de 2027.
- [x] Na grade, abril de 2027 está desabilitado; escolher outubro abre outubro.
- [x] A soma de `entries` por pessoa é igual a `totals`, no feito e no previsto.
- [x] Mês sem nada mostra o vazio no lugar da pizza e mantém o rodapé.
- [x] No tema claro e no escuro, a 390 px, nada corta nem se sobrepõe (conferido no navegador).

## Decisões na implementação
- A porcentagem é inteira, mas só dá 100% com tudo feito e nunca 0% com algum tempo: 99,9% não vira "100%" com tarefa em aberto.
- Toda fatia ocupa pelo menos perto de 1% da pizza: abaixo disso ela sumia no vão. A lista mostra a porcentagem de verdade.
- O ícone aparece da fatia de uns 8% para cima. É branco, ou quase preto nas quatro cores em que o branco não se lê (laranja, mostarda, lima e turquesa).
- "Sem categoria" inclui a tarefa cuja categoria o app não conhece, como na aba Tarefas. Antes disso, a tela busca a lista de categorias de novo: a que falta pode ser nova, criada no outro aparelho.
- Se a lista de categorias não carrega, a tela mostra o erro com "Tentar de novo", e não o mês inteiro como "Sem categoria".
- Na folha, cada imprevista é uma linha, mesmo com nome repetido: são afazeres diferentes.
- Num mês futuro, a folha diz "Fevereiro de 2027 · previsto: 9h 10min".
- Sem nada feito nem em aberto, a pessoa fica com "Nada previsto", sem porcentagem e sem barra.
- Na lista, a porcentagem fica embaixo do tempo, e não ao lado: a 320 px, "Lavanderia" quebrava no meio.
- Na folha com muitas tarefas, só a lista rola: o nome da categoria e o "Fechar" ficam à vista. A folha abre com o foco nela, para rolar pelo teclado.
- Os filtros continuam ao trocar de mês, e não há limite para trás.
- Se o dia vira com a tela aberta, o primeiro toque busca o mês de novo. Sem toque, ela segue com os números de quando abriu: recarregar sozinha ao voltar do fundo é só da Hoje.
- A tela espera as categorias para mostrar a pizza. Antes disso, tudo apareceria como "Sem categoria" por um instante.

## Plano de testes (TDD)
1. `hours_test.go`: `entries` do feito, com excluída, imprevista e tarefa que mudou de categoria.
2. `hours_test.go`: `entries` do previsto; a soma bate com `totals`.
3. `httpapi/occurrences_test.go`: o contrato.
4. `hours.test.ts`: filtrar, somar por categoria e por tarefa, porcentagens, meses. Saem os testes de semana.
5. Teste da pizza: ângulos, fatia única, ícone só quando cabe.
6. `Horas.test.tsx`: a tela, a folha, a grade e os três tipos de mês.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev, no celular e nos dois temas: mês atual, passado e futuro, uma fatia fina e o filtro de duas categorias.

## Perguntas em aberto
Nenhuma.

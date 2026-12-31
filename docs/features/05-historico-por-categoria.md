# 05 · Filtro de categoria no Histórico

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
Ver no histórico só as feitas de uma ou mais categorias.

## O que o dono decidiu
- Pedido de 30/12/2026, feature 1: "Adicione um filtro de categoria na página de histórico de tarefas."
- Rodada 1: **"Várias"** categorias ao mesmo tempo. Vale para o Histórico, a aba Tarefas e Horas.

## Escopo
- Chip **Categoria** abaixo do filtro de pessoas. Abre uma folha com todas as categorias cadastradas e "Sem categoria", para marcar quantas quiser.
- "Aplicar" filtra e fecha; "Limpar" desmarca tudo; fechar sem aplicar não muda nada (recomendação: cada toque seria uma busca nova).
- Soma com o filtro de cima: "Ana" e "Cozinha" mostram as feitas por Ana na Cozinha. O mesmo com "Imprevistas".
- O chip mostra o que está valendo: ladrilho e nome com uma categoria, "2 categorias" com mais.
- A folha é um componente só, reaproveitado nas specs 06 e 07.

## Fora do escopo
- Lembrar o filtro ao sair da tela: nenhum filtro do app lembra.

## Notas pelas regras
- "A tarefa mostra sempre a categoria atual dela (inclusive no histórico, mesmo excluída); a imprevista guarda a própria": o filtro usa essa mesma categoria, a que aparece na linha.
- O histórico vem em páginas, então o filtro é no back: filtrar só o que já carregou esconderia feitas antigas.
- Sem categoria cadastrada, o chip não aparece.

## Textos novos da interface (para aprovar)
- Chip: "Categoria" · "2 categorias"
- Folha: "Filtrar por categoria" · "Aplicar" · "Limpar"
- Vazio com filtro: "Nada feito com esse filtro."

## Contrato da API
| Método e rota | Entrada | Saída | Erros |
|---|---|---|---|
| `GET /history` | novo `category=c1,c2`; `-` = sem categoria; ausente = todas. Combina com `by` ou com `unplanned` | como hoje | como hoje |

## Critérios de aceite
Feitas de exemplo: `t1` (categoria `cat-1`), `t2` (`cat-2`, excluída), `t3` (sem categoria) e uma imprevista (`cat-1`).
- [ ] `category=cat-1` traz `t1` e a imprevista; `cat-1,cat-2` traz também a da excluída; `-` traz só `t3`.
- [ ] `by=user-a&category=cat-1` traz só as feitas por `user-a` na categoria.
- [ ] `t1` muda para `cat-2`: as feitas antigas dela passam a sair em `cat-2`.
- [ ] 40 feitas alternando as duas categorias, página de 5: `category=cat-1` devolve as 20, em ordem, sem repetir nem pular.
- [ ] Marcar Cozinha e Lavanderia e tocar em Aplicar faz uma busca só, com `category=c1,c2`; o chip mostra "2 categorias".
- [ ] "Carregar mais" leva o filtro junto com o cursor.
- [ ] Fechar a folha sem aplicar não busca nada.
- [ ] Filtro sem resultado mostra "Nada feito com esse filtro."

## Decisões na implementação
- O chip leva uma seta para baixo: diz que abre uma folha, e não que liga e desliga.
- "Sem categoria" conta no número do chip: com ela e Cozinha, "2 categorias".
- Aplicar sem ter mudado nada só fecha a folha: a lista já é a certa.
- "Nada feito com esse filtro." vale também para pessoa e Imprevistas: antes dizia "Nada feito ainda." mesmo com feitas de outra pessoa no histórico.
- Trocar o filtro descarta o cursor e a página que ainda vinha do anterior. Era um defeito antigo: com mais de 30 feitas, a lista nova podia repetir ou pular linhas, e o filtro de categoria o deixaria mais visível.
- No back, a categoria é filtrada no Go, em blocos de 100 feitas: ela mora na tarefa, então o DynamoDB não tem como filtrar.
- Entrar no Histórico busca as categorias de novo: o app só as buscava ao abrir, e a criada depois, no outro aparelho, faltava na folha e na linha.
- Leitor de tela: com uma categoria valendo, o chip se chama "Categoria: Cozinha"; a lista vazia é anunciada, porque o foco volta para o chip.
- Com muitas categorias a folha rola, e o Aplicar fica abaixo da dobra em tela pequena: a partir de 12 categorias em 320×568 e de 16 em 375×667.

## Plano de testes (TDD)
1. `service_test.go`: o filtro por categoria, combinado com pessoa e imprevistas, e a tarefa que mudou de categoria.
2. `service_test.go` e `dynamo_test.go`: a paginação com filtro, com o cursor no último item consumido.
3. `httpapi/occurrences_test.go`: o parâmetro `category`.
4. Front: teste da folha de categorias (marcar, limpar, aplicar, fechar), `history.test.ts` e `Historico.test.tsx`.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev: filtrar por duas categorias com "Ana" marcado e rolar até carregar mais.

## Perguntas em aberto
Nenhuma.

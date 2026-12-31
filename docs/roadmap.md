# Roadmap: features depois do MVP

O MVP (features 1–8 de `docs/mvp.md`) está em produção. Este arquivo guarda as próximas features e os detalhes de implementação já discutidos com o dono, para serem executadas depois.

- A ordem do arquivo é a ordem sugerida de execução.
- Status: `planejada` → `spec` (escrita, esperando a aprovação do dono) → `aprovada` → `em andamento` → `feita`.
- A partir do item 3, cada item tem a sua spec em `docs/features/NN-nome.md`.
- Quando um item fica pronto, as regras de negócio dele passam para o `CLAUDE.md` da raiz (como as do MVP), e aqui o item fica só com o status e o commit.
- O visual segue os tokens do `CLAUDE.md` da raiz. Item sem mockup usa os componentes que já existem.
- Todo item segue a metodologia do projeto: TDD estrito, checagens antes do commit, deploy em dev para validar.

---

## 1. A feita aparece no painel de quem fez

**Status:** feita · **Commit:** `9ad5e77`

---

## 2. Registrar tarefa imprevista

**Status:** feita · **Commit:** `10a5146`

---

## 3. Toque na tarefa abre as ações

**Status:** em andamento · **Spec:** [`features/03-toque-na-tarefa.md`](features/03-toque-na-tarefa.md)

O "⋯" sai da Hoje e do Histórico: tocar na linha abre as ações. Tocar no nome do dia volta para hoje.

---

## 4. Imprevista pendente

**Status:** aprovada · **Spec:** [`features/04-imprevista-pendente.md`](features/04-imprevista-pendente.md)

A imprevista nasce pendente, para hoje ou uma data futura. Desfazer devolve à lista; só Excluir apaga.

---

## 5. Filtro de categoria no Histórico

**Status:** aprovada · **Spec:** [`features/05-historico-por-categoria.md`](features/05-historico-por-categoria.md)

Uma ou mais categorias, somando com o filtro de pessoa. Traz a folha de categorias usada nos itens 6 e 7.

---

## 6. Tarefas: filtros e próxima ocorrência

**Status:** aprovada · **Spec:** [`features/06-tarefas-filtros-e-folha.md`](features/06-tarefas-filtros-e-folha.md)

Filtros de categoria, repetição e tipo. Tocar na tarefa mostra a próxima ocorrência e "Editar tarefa".

---

## 7. Horas: pizza, filtros e progresso do mês

**Status:** aprovada · **Spec:** [`features/07-horas-por-categoria.md`](features/07-horas-por-categoria.md)

Só por mês: pizza por categoria, filtros de pessoa e categoria, e o feito de cada um contra o esperado.

---

## 8. Barra do dia

**Status:** aprovada · **Spec:** [`features/08-barra-do-dia.md`](features/08-barra-do-dia.md)

Barra de progresso em minutos no topo da Hoje, com um efeito quando o dia fecha.

---

## Como entregar

- Back (`backend/`): `go vet ./...` e `go test ./...`. Front (`frontend/`): `npm run check` e `npm test`.
- Branch `development`, um commit por passo verde. O push faz o deploy em dev; o item só fecha depois de conferido lá.
- Produção (`main`): só com autorização do dono, a cada vez.

## Respostas do dono

### Rodada 1 (30/12/2026)

- Datas da imprevista pendente: "Hoje ou futura".
- Semana ou Mês em Horas: "Some: só mês".
- Filtro de categoria: "Várias" ao mesmo tempo, igual no Histórico, em Tarefas e em Horas.
- Rodapé de Horas: "Uma por pessoa".

### Aprovação (31/12/2026)

- As seis specs (itens 3 a 8) aprovadas. Execução na ordem, com o dono conferindo cada uma no fim.

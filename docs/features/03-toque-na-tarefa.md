# 03 · Toque na tarefa abre as ações

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
Tocar numa tarefa abre as opções dela, sem o "⋯". Tocar no nome do dia, na pílula da Hoje, volta para hoje.

## O que o dono decidiu
Pedido de 30/12/2026, ajustes 3 e 4:
- "Remova os '...' ao lado de uma tarefa, esse modal de opções deve abrir quando o usuário clicar em uma tarefa agora."
- "O componente de navegação no header que indica o dia (…) ao ser clicado, deve voltar para o dia de Hoje."

## Escopo
- **Hoje:** o "⋯" sai das linhas atrasada, pendente e feita. Tocar na linha, fora do círculo, abre a mesma folha que ele abria.
- **Histórico:** o mesmo nas feitas.
- **Pílula da Hoje:** fora de hoje, tocar no nome do dia volta para hoje, no mesmo painel. As setas não mudam.

## Fora do escopo
- Aba Tarefas: não tem "⋯"; o toque dela está na spec 06.
- Ação nova nas folhas.

## Notas pelas regras
- "Concluir em um toque": o círculo continua concluindo direto, sem abrir a folha.
- "Tocar no nome da tarefa abre a edição" deixa de valer: a edição fica dentro da folha, em "Ver e editar tarefa", que já existe.
- "Fantasma não tem círculo, ⋯ nem link": a linha "previsão" continua sem toque.
- "Tarefa excluída continua no histórico, sem ações": a linha dela continua sem toque.
- Alvo mínimo de 44 px: vale para a linha e para o nome do dia.

## Textos novos da interface (para aprovar)
Nada muda no que se vê. Só no leitor de tela, o nome do dia vira "Sábado, 26/12, voltar para hoje".

## Critérios de aceite
Fixture da Home: 15/12, Ana logada.
- [x] Não existe mais o botão "Mais ações para…" na Hoje nem no Histórico.
- [x] Tocar em "Louça" abre "Ações para Louça" com Feita, Passar para Bruno, Pular esta vez e Ver e editar tarefa, sem chamar nenhuma rota.
- [x] "Regar as plantas" tem duas atrasadas: tocar na de ontem e depois em Feita chama `POST /occurrences/t1/2026-12-14/complete`.
- [x] Tocar em "Fazer o café" (feita) abre Ajustar tempo e Desfazer.
- [x] Tocar no círculo de "Louça" conclui e não abre a folha.
- [x] "Ver e editar tarefa" leva a `/tarefas/t2`.
- [x] A linha "previsão" não é botão.
- [x] Histórico: a feita abre a folha; a de tarefa excluída não é botão.
- [x] Em "Sábado, 26/12" no painel de Bruno, tocar no nome do dia mostra Hoje, ainda no painel de Bruno.
- [x] Em Hoje, tocar no nome do dia não faz nada nem busca de novo.
- [x] Teclado: Enter e espaço na linha abrem a folha; ao fechar, o foco volta para a linha.

## Plano de testes (TDD)
1. `Home.test.tsx`: os testes que usam "Mais ações para…" passam a tocar na linha; entram os do círculo, da previsão e do teclado.
2. `Home.test.tsx`: o nome do dia volta para hoje e mantém o painel; em Hoje não busca de novo.
3. `Historico.test.tsx`: o toque na feita; a excluída sem botão.

## Decisões na implementação
O dono não viu estas antes:
- O alvo é a linha inteira, com o círculo por cima, e não só o texto: não sobra área morta.
- O leitor de tela lê o próprio texto da linha ("Regar as plantas ontem · 10 min"): distingue as duas atrasadas sem texto novo.
- Só afunda no toque a linha que abre algo. A previsão e a feita de tarefa excluída pararam de afundar.
- Em Hoje, o nome do dia fica desabilitado, como a seta. Ele responde só no texto, com folga até as setas: um toque que escorrega do "›" não volta para hoje.
- Toque duplo na linha não aciona a folha: ela só aceita toque 0,3 s depois de abrir. Sem isso, o segundo toque caía em Feita, Passar, Pular ou Desfazer.
- Enquanto o círculo conclui, a linha não abre as ações: a ocorrência ainda vai mudar.
- Desfazer pelo aviso depois de voltar para hoje recarrega Hoje, e não o dia em que a ação foi feita. O defeito já existia; o atalho novo o deixava fácil de achar.
- O cartão das atrasadas ganhou 6 px à direita, no lugar da folga que era do "⋯".
- Dentro do botão, o Chrome lia "Feita porvocê": o texto passou a sair numa string só.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev, no celular: tocar numa pendente, numa atrasada e numa feita; andar três dias e voltar pelo nome do dia.

## Perguntas em aberto
Nenhuma.

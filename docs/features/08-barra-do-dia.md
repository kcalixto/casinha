# 08 · Barra do dia

> Status: em andamento · Roteiro: [`docs/roadmap.md`](../roadmap.md)

## Objetivo
Ver no topo da Hoje quanto do dia já foi feito, em minutos, e comemorar quando ele fecha.

## O que o dono decidiu
Pedido de 30/12/2026, feature 5: no lugar de "Seu dia: X tarefas · cerca de Y min", "uma barra de progresso gamificada que apresenta quantos minutos de tarefas foram feitos, e quanto é o total do dia"; animada; em 100%, "um efeito bem divertido e animado (…) fique livre para escolher qual efeito será - me surpreenda!"

## Escopo
- **Barra**, em Hoje, nos dois painéis: "Seu dia" ou "Dia de Bruno", "10 min de 50 min" e a barra na cor da pessoa. A casinha do app anda na ponta da barra e dá um pulo quando ela avança (recomendação).
- **Feito** = tempo real das feitas do dia. **Total** = feito + duração média das que estão em aberto, com as atrasadas (recomendação: o resumo de hoje já as soma, e sem elas um dia só de atrasadas nasceria completo).
- **Em 100%:** "Seu dia completo!" e o efeito.

O efeito é surpresa, como pedido. Aqui ficam só os limites dele:
- Só acontece quando uma **Feita** completa o painel aberto (recomendação). Pular, passar ou excluir a última enche a barra sem efeito; abrir o app com o dia já completo também não repete.
- Dura no máximo 4 s, não bloqueia nenhum toque e some sozinho.
- Sem biblioteca nova.
- Com `prefers-reduced-motion`, não há efeito: só a barra cheia e o texto.

## Fora do escopo
- Dias futuros: continuam com o resumo em texto ("2 tarefas no sábado · cerca de 1h05").
- Pontos, sequência de dias e placar entre os dois: não foi pedido, e a regra é não comparar.
- Som.

## Notas pelas regras
- "O progresso conta a feita só no painel do responsável": a barra segue a mesma regra. O que Ana fez para Bruno conta no dia de Bruno.
- "1 de 3 feitas" continua no título da lista.
- A feita adiantada soma nos dois lados: foi trabalho de hoje.
- Dia sem nada feito nem em aberto: "Seu dia: nada pendente", como hoje, sem barra.

## Textos novos da interface (para aprovar)
- "Seu dia" · "Dia de Bruno" · "10 min de 50 min"
- Em 100%: "Seu dia completo!" · "Dia de Bruno completo!" · "50 min"

Saem "Seu dia: 3 tarefas · cerca de 40 min" e a versão da outra pessoa.

## Critérios de aceite
Fixture da Home: 15/12, Ana logada.
- [x] Abre com "Seu dia", "10 min de 50 min" e a barra em 20%: 10 feitos, 20 de hoje e 20 atrasados.
- [x] No painel de Bruno: "Dia de Bruno", "30 min de 1h15", 40%. Os 30 são de uma tarefa de Bruno feita por Ana, e não contam no dia de Ana.
- [x] Concluir "Louça" (20 min): "30 min de 50 min", e a barra anima de 20% a 60%.
- [x] Ajustar "Fazer o café" de 10 para 30 min: "30 min de 1h10", 43%.
- [x] Concluir a última em aberto: "Seu dia completo!" e o efeito, uma vez.
- [x] Pular a última em aberto: barra cheia, sem efeito.
- [x] Abrir com o dia completo: sem efeito. Desfazer e concluir de novo: com efeito.
- [x] Durante o efeito, "Desfazer" no aviso funciona.
- [x] Em 4 s, o efeito saiu da tela.
- [x] Com `prefers-reduced-motion`: sem efeito e sem animação na barra.
- [x] Dia sem nada: "Seu dia: nada pendente", sem barra. Dia futuro: o resumo em texto.
- [x] Leitor de tela: `progressbar` com o nome "Seu dia" e o valor "10 min de 50 min"; o efeito é invisível para ele.

## Plano de testes (TDD)
1. `today.test.ts`: feito, total e porcentagem do painel (atrasadas, tempo real, feita para a outra pessoa, adiantada, vazio).
2. Teste da barra: textos, `progressbar`, 100%.
3. `Home.test.tsx`: os números dos dois painéis, dia futuro, dia sem nada.
4. `Home.test.tsx`: quando o efeito acontece, quando não acontece, e que ele some.

## Entrega
Como no [roteiro](../roadmap.md#como-entregar). Conferir em dev, no celular e nos dois temas: completar um dia de verdade.

## Perguntas em aberto
Nenhuma.

## Decisões na implementação
- **A barra enche a partir do zero** ao abrir e ao trocar de painel. Nas recargas, anda do valor anterior até o novo.
- **Em 100%, o leitor de tela também ouve "Seu dia completo!"**: é o nome da barra, com o total no valor.
- **Carregando, aparece a barra vazia**, da mesma altura, no lugar da linha cinza de antes: a lista não pula quando os dados chegam.
- **O topo de Hoje ficou 38 px mais alto que o dos dias futuros**, que seguem com o texto: a lista sobe ou desce esse tanto na troca.
- **Desfazer corta o efeito na hora**, e trocar de painel também. Recarregar durante o efeito não o corta.
- **A Feita vale para o painel dela:** se a pessoa troca de painel antes da resposta, o outro não comemora. A Feita que falha só recarrega o dia.
- **Recarga fora de ordem (defeito antigo, corrigido aqui):** com duas ações seguidas, a resposta mais velha podia chegar por último, e a tarefa recém-feita voltava a aparecer pendente. Os pedidos do dia agora são numerados, e a velha é descartada.

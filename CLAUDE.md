# Casinha: handoff de design para implementação

PWA de tarefas domésticas para um casal (Kauã e Giovanna). O critério de justiça é o **tempo trabalhado**.

- Requisitos de produto: `docs/mvp.md` (fonte da verdade para regras de negócio e para o que está fora do MVP).
- Visual e telas: `telas/*.dc.html` (fonte da verdade para layout, cores, textos e espaçamentos).

## Sobre os arquivos `telas/*.dc.html`

São mockups exportados de um canvas de design. Use-os como **referência visual**, não como código para reaproveitar:
- Os estilos estão inline em cada elemento: copie valores (cores, tamanhos, raios, gaps) daí.
- `<x-dc>`, `<sc-for>`, `<sc-if>`, `{{ ... }}` e `class Component extends DCLogic` são de um runtime de mockup que não existe aqui. Ignore-os; o bloco `<script type="text/x-dc">` às vezes traz dados de exemplo e a lógica de estado da tela, úteis como referência.
- `support.js` não existe; os arquivos não abrem sozinhos no navegador.
- Os dados (tarefas, horas) são exemplos.

| Arquivo | Tela |
|---|---|
| `Main.dc.html` | Design system (cores, tipografia, componentes) |
| `Login.dc.html` | Login só com senha |
| `InstalarIphone.dc.html` / `InstalarAndroid.dc.html` | Guia de instalação do PWA (passo 1 de 2) |
| `Notificacoes.dc.html` | Pedido de permissão de web push (passo 2 de 2) |
| `HomeKaua.dc.html` | Hoje, meu painel (com atrasadas) |
| `HomeGiovanna.dc.html` | Hoje, painel da outra pessoa (com aviso pós-conclusão) |
| `Feita.dc.html` | Folha "Quanto tempo levou?" (ajuste opcional do tempo) |
| `Acoes.dc.html` | Folha de ações da tarefa (⋯) |
| `Tarefas.dc.html` | Lista de tarefas |
| `NovaTarefa.dc.html` | Cadastro/edição de tarefa |
| `Horas.dc.html` | Total de horas por semana/mês |

## Tokens

- Fonte: **Nunito** (400, 600, 700, 800), Google Fonts.
- Cores:
  - fundo `#F4F2F8`, superfície `#FFFFFF`, borda `#E7E3EF`
  - texto `#2B2840`, texto suave `#6B6880`
  - Kauã `#3B6FB6` / fundo `#E3ECF8`
  - Giovanna `#B4492A` / fundo `#FBE6DE`
  - atrasada `#9A5B00` (texto `#7A4800`) / fundo `#FFF3D6`
  - feita `#2F7D5B` / fundo `#E2F2EA`
  - barra inferior ativa: pílula `#ECE8F4`
- Tipografia: título 28/800 · seção 18/800 · tarefa 16/700 · corpo 15/400 · detalhe 13/600.
- Raios: cartão 18, blocos 24, folhas (bottom sheet) 28 no topo, botões em pílula (999).
- Toque: toda área clicável tem no mínimo 44×44 px. Botão principal: 56 px de altura, fundo `#2B2840`.
- Ícones: SVG de traço (stroke 2, pontas arredondadas). Sem emoji.
- A cor de cada pessoa marca o que é dela: avatar, círculo de concluir, topo do painel.

## Navegação

- Login → (só na primeira vez: instalar → ativar avisos) → Hoje.
- Barra inferior com 3 abas: **Hoje · Tarefas · Horas**.
- Na Hoje, os avatares K/G no topo trocam entre os dois painéis. Ao abrir, mostra o painel de quem está logado.
- O guia de instalação detecta o sistema (iOS/Safari ou Android/Chrome) e abre na tela certa, com link para trocar.
  - Android: botão "Instalar app" usa `beforeinstallprompt`; passos manuais como alternativa.
  - iPhone: passos Compartilhar → "Adicionar à Tela de Início".
  - Se o app já está em modo standalone, pule o guia.
- O pedido de notificação só aparece depois da instalação (no iOS, push só funciona no PWA instalado) e é disparado pelo toque em "Ativar avisos".

## Comportamentos de interface

- **Concluir em um toque:** o círculo à esquerda conclui a tarefa com a duração média. Mostra um aviso (toast) com "Ajustar" (abre a folha `Feita`) e "Desfazer".
- Concluir uma tarefa do outro painel faz de quem tocou o executor ("Feita por você").
- **⋯** abre a folha de ações: Feita · Passar para [outra pessoa] (delegar) · Pular esta vez (= deletar só a ocorrência) · Ver e editar tarefa.
- Tocar no nome da tarefa abre a edição.
- **Atrasadas:** faixa compacta no topo do painel, só se houver alguma. Ocorrências acumuladas aparecem como uma linha com selo "×N", não como linhas repetidas. Sem atrasadas: linha discreta "Nada atrasado".
- Feitas do dia ficam no fim da lista, riscadas, com quem fez e o tempo.
- Salvar uma tarefa nova dispara web push para os dois.
- Horas: só o total de cada pessoa por semana ou mês, sem comparação nem diferença.

## Pontos de implementação a decidir

O documento do MVP não define stack. Ele exige um servidor para autenticação por senha, para os dados compartilhados entre os dois celulares e para enviar web push (chaves VAPID). Proponha a stack antes de começar e confirme com o usuário.

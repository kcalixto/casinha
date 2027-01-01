# MVP: app de tarefas domésticas para um casal

Documento para o Claude Design criar o design system, a navegação e as telas.

## O que é
Um web app (PWA) para duas pessoas, UserA e UserB, dividirem as tarefas da casa de forma justa e lembrarem do que precisa ser feito. A dor principal é a justiça na divisão. O critério de justiça é o **tempo trabalhado**, e o app mostra isso com o total de horas de cada um.

Princípio do produto: **simplicidade máxima**. Cada decisão abaixo existe para ter poucas telas, poucos campos e poucos toques.

## Direção de design
- **Idioma:** português (BR). O nome do app fica a cargo do Design, com sugestões simples.
- **Tom visual:** leve e acolhedor, com cores suaves e cantos arredondados, em clima afetuoso de casal.
- **Dispositivo:** celular primeiro, instalado como PWA no Android (Chrome) e no iPhone (tela inicial). O desktop é secundário.
- **Uso:** rápido e no meio da correria. Marcar uma tarefa como feita deve exigir um toque, no máximo dois.
- **Navegação e telas:** o Design propõe a estrutura a partir das features abaixo. Esperam-se, no mínimo, a home, a lista e o cadastro de tarefas e o painel de horas.

## Usuários
- Só duas pessoas, com uma senha cada.
- Os dois enxergam tudo um do outro.
- Não há cadastro, recuperação de senha nem perfil.

## Features

### 1. Login
Uma tela simples com um campo de senha. A senha identifica quem está usando o app.

### 2. Home
- Duas visões lado a lado, como dois painéis, um por pessoa.
- Ao abrir, a pessoa vê o **próprio painel**. Um toque no ícone da outra pessoa mostra o painel dela.
- Cada painel lista as **tarefas do dia** e as **atrasadas**.
- Nos dois painéis é possível marcar tarefas como feitas. Se a pessoa marca uma tarefa do outro, ela passa a ser a executora.
- Cada tarefa oferece quatro ações: **feita**, **deletar** (só aquela ocorrência), **delegar** (passar para a outra pessoa) e abrir o detalhe.

### 3. Marcar como feita
- O tempo gasto vem **preenchido com a duração média** da tarefa, e a pessoa pode editá-lo se quiser.
- Informar o tempo real é opcional. Se não editar, vale a média.

### 4. Lista e cadastro de tarefas
CRUD completo. Campos de uma tarefa:
- **Título.**
- **Duração média**, em minutos.
- **Esforço**, com poucos níveis. É uma classificação do esforço físico, combinada entre os dois.
- **Frequência**, no estilo do TickTick:
  - Repetição diária, semanal em dias escolhidos, mensal e anual, cada uma com "a cada N".
  - Cada tarefa escolhe se repete pela **data prevista** ou **a partir da conclusão**.
- **Responsável**, em dois modos:
  - **Fixa:** é sempre a mesma pessoa.
  - **Alternada:** a vez passa para a outra pessoa depois de cada execução. Quem vem a seguir depende de quem fez por último.

### 5. Ciclo de vida de uma ocorrência
- **Pendente:** ainda não foi feita.
- **Atrasada:** pendente que passou do prazo. Se a tarefa repete pela data prevista e a próxima ocorrência chega, as duas **acumulam** e ficam visíveis.
- **Feita:** conta horas e define quem foi o último executor.
- **Deletada:** a pessoa decidiu não fazer só aquela ocorrência. Não conta horas e as próximas seguem normais. Em tarefas que repetem a partir da conclusão, a próxima conta a partir da data da deleção.
- **Delegada:** a ocorrência passa para a outra pessoa. Em tarefas alternadas, isso também ajusta a próxima vez.

### 6. Painel de horas
O **tempo trabalhado** em cada **mês**: em que **categorias** ele foi gasto e quanto do esperado cada pessoa já fez, com filtro por pessoa e por categoria. Sem comparação nem diferença entre os dois.

### 7. Notificação (web push)
- No MVP, a notificação serve só para avisar que **uma tarefa nova foi cadastrada**. Recebe só a outra pessoa: quem cadastrou já sabe. Tocar no aviso abre a lista de tarefas.
- Os avisos podem ser ligados e desligados nos ajustes.
- Ela não avisa tarefas do dia nem tem horário.
- A tela precisa pedir permissão de notificação com um toque do usuário. No iPhone isso só é possível depois de adicionar o app à tela inicial, então o fluxo de instalação precisa ser claro nos dois sistemas.

### 8. Histórico e ajustes
- Uma aba **Ajustes** reúne o que não é do dia a dia: quem entrou, o **histórico de tarefas** e o botão de sair.
- O histórico lista as tarefas feitas, por dia, com quem fez e quanto tempo levou, com filtro por pessoa e por categoria.
- Qualquer conclusão pode ser **desfeita** (volta a ficar pendente) ou ter o **tempo ajustado**, por qualquer um dos dois, na Home ou no histórico.

## O que guardar em cada conclusão
Cada tarefa concluída registra o tempo gasto, o esforço da tarefa naquele momento e quem executou. Isso aparece no histórico e no painel de horas.

## Fora do MVP
O Design não deve criar telas para:
- Categorias de tarefa.
- Pontuação ou peso das tarefas.
- Avisos de tarefa estranha ou de acúmulo de horas.
- Calendário mensal.
- Regras personalizadas de responsável.
- Notificação de tarefas do dia ou por horário.
- Ausência de uma das pessoas.

## Perguntas em aberto para o Design resolver
- Como mostrar tarefas atrasadas e acumuladas sem pesar na home.
- Como diferenciar visualmente "meu painel" e "painel da outra pessoa".
- Como guiar a instalação do PWA e o pedido de notificação nos dois sistemas.

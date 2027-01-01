# frontend: como mexer aqui

React + Vite + TypeScript, PWA servido do S3 atrás do CloudFront. As **regras de negócio** estão no `CLAUDE.md` da raiz e em `docs/mvp.md`; o visual em `telas/*.dc.html`. Aqui só o que é deste pacote.

## Comandos

```sh
npm run dev      # localhost:5173, API em http://localhost:8080 (go run ./cmd/local no backend)
npm test         # vitest + Testing Library (jsdom)
npm run check    # tsc -b --noEmit
npm run build    # produção (injeta a CSP via <meta>)
npx oxlint
```

## Mapa

- `src/lib/session.ts`: token + usuário em `localStorage` (o PWA instalado precisa manter a sessão).
- `src/lib/api.ts`: todo `fetch` passa por `request()`: base `VITE_API_URL`, Bearer da sessão, 401 limpa a sessão.
- `src/App.tsx`: rotas. `RequireSession` revalida com `GET /me` e envolve tudo no `UsersProvider`; `TabLayout` põe a barra inferior em `/`, `/tarefas`, `/horas` e `/ajustes*` (o form não tem barra).
- `src/lib/users.tsx` + `users-context.ts`: `UsersProvider` busca `GET /users`; `useMe()` e `useUsers()` (`users`, `byId`). Avatares usam `components/Avatar.tsx`.
- `src/lib/tasks.ts` (tipos, espelho do back) e `src/lib/recurrence.ts` (textos: `describeTask`, `everyLabel`, `dateLabel`).
- `src/pages/`: uma tela por arquivo, nomeada como o mockup (`Login`, `Home` = aba Hoje, `Tarefas`, `TarefaForm` = criar e editar, `Horas`).
- `src/lib/today.ts`: tipos e chamadas de `GET /today`, `GET /day/:date` (`fetchDay`) e das ações de ocorrência, mais os textos da Home (`panelOf`, `headerDate`, `overdueLabel`, `summaryLabel`, `daySummaryLabel`, `progressLabel`, `detailLabel`, `dayNavLabel`, `anticipatedLabel`), a janela (`windowEnd`, `prevDay`, `nextDay`) e `actionsOf`.
- `src/lib/categories.ts` (rotas de `/categories`; `NO_CATEGORY` = `'-'`, o "Sem categoria" dos filtros), `categories-context.ts` (`useCategories()`: `categories`, `loaded`, `byId`, `reload`; fora do provider, lista vazia) e `categories-provider.tsx` (`CategoriesProvider`, no `RequireSession`; `initialCategories` nos testes). `src/lib/category-options.ts`: `ICONS`, `COLORS`, `colorName`, `iconOf` (desconhecido → `Ellipsis`), a partir do JSON do back. Telas `Categorias` (`/ajustes/categorias`) e `CategoriaForm` (`/nova`, `/:id`; mover e excluir).
- `src/lib/task-list.ts`: aba Tarefas. `TaskFilter`, `filterTasks` e `countLabel` (os três filtros, no front) e a próxima ocorrência (`fetchNext` = `GET /tasks/:id/next`, chamada ao abrir a folha; `nextLines`, as duas linhas do texto).
- `src/lib/hours.ts`: aba Horas. `fetchHours(mês, forecast)` = `GET /hours` do mês inteiro (com a previsão no mês atual e nos futuros), uma `Entry` por pessoa e tarefa. O resto é conta no front, e trocar um filtro não busca de novo: `filterEntries`, `forecastOnly` (mês futuro), `byCategory` (as fatias), `byTask` (a folha), `progress` (o rodapé), `percent`. Mês é o texto `YYYY-MM` (`addMonths`, `monthLabel`).
- `src/lib/pie.ts`: a geometria da pizza (`pieShapes`: contorno de cada fatia e onde o ícone cabe).
- `src/lib/unplanned.ts`: `POST /unplanned`, o texto do aviso (`unplannedToast`) e a pergunta do Excluir. A imprevista chega com `unplanned: true` no `/today`, no `/day` e no `/history` (selo `.unplanned-tag`, Excluir por `deleteOcc`, sem "Ver e editar tarefa", tempo sem falar em média).
- `src/lib/history.ts`: `GET /history` (cursor; filtro `by` = `''`, alias ou `'unplanned'`, somado a `categories`), `groupByDay`, `dayLabel`, `todaySP`. `src/lib/use-closable.ts`: estado de folha com saída animada.
- `src/components/`: `Sheet` (folha inferior genérica: Esc, fundo, foco preso; rola por dentro se for alta), `ImprevistaSheet` (cadastro da tarefa imprevista), `Segmented` e `DurationStepper` (do cadastro de tarefa, reaproveitados na imprevista; o máximo é parâmetro: 120 na tarefa, 240 na imprevista), `DayNav` (pílula `‹ dia ›` da Hoje; o nome do dia volta para hoje), `AcoesSheet` (toque na pendente, só com as ações de `actions`), `FeitaAcoesSheet` (toque na feita: ajustar tempo, desfazer e, na imprevista, excluir), `Acao` (a linha dessas folhas: ícone, título e apoio), `FeitaSheet` ("Quanto tempo levou?"; sem `average` fala do que contou), `Toast` (aviso com ações, some em 6 s), `CategoryTile` (ladrilho), `CategoryPicker` (escolha nos formulários), `CategoryFilter` (chip que abre a folha para marcar uma ou mais categorias; só chama `onChange` no Aplicar; ao montar, busca `/categories` de novo), `ChoiceFilter` (chip de filtro de uma opção só: o chip mostra a que vale, tocar numa opção já aplica), `TarefaSheet` (toque na tarefa, na aba Tarefas: próxima ocorrência e "Editar tarefa"), `Pizza` (o SVG de Horas; `aria-hidden`, porque o teclado e o leitor de tela ficam com a lista de baixo), `CategoriaHorasSheet` (as tarefas de uma categoria em Horas), `MesSheet` (a grade de meses), `CategoryMark` (ladrilho pequeno + nome só para leitor de tela, nas linhas), `Skeleton`/`SkeletonRows`, `DoneBy` ("Feita por …").
- `src/pages/Ajustes.tsx` (quem entrou, link do histórico, linha "Avisos de tarefa nova" com o estado de `pushStatus()`, "Instalar o app" fora do standalone, Sair) e `Historico.tsx` (`/ajustes/historico`, dentro das abas).
- `public/sw.js`: service worker só de web push (`push` → `showNotification` com `{title, body, url}`; `notificationclick` → foca/navega ou abre `url`). Sem handler de `fetch` nem cache. Registrado no `main.tsx`; testado em `src/sw.test.ts` com um `self` simulado.
- `src/lib/platform.ts`: `isStandalone()`, `detectPlatform()` (iPad que se diz Mac + toque = `ios`).
- `src/lib/push.ts`: `pushSupport()` (`needs-install` no iOS fora do standalone), `enablePush()`, `disablePush()`, `syncPush()` (chamado pelo `RequireSession` depois do `/me`), `pushStatus()` (linha dos Ajustes). Rotas `POST`/`DELETE /push/subscriptions`.
- `src/lib/install.ts`: captura do `beforeinstallprompt`/`appinstalled` (`startInstallCapture`, `installState`, `promptInstall`), flags de primeira vez em `localStorage` (`casinha.onboarding`: `installSkipped`, `pushAsked`) e `nextOnboardingStep()` (Login → `/instalar` → `/avisos` → `/`).
- `src/pages/Instalar.tsx` (`/instalar`, passo 1) e `Avisos.tsx` (`/avisos`, passo 2): dentro do `RequireSession`, sem barra. `components/StepIndicator.tsx` é o "Passo N de 2".
- `src/styles.css`: tokens do design system como CSS vars (claro em `:root`, escuro no `@media (prefers-color-scheme: dark)`) + estilos por tela, em seções comentadas.
- `src/lib/theme.ts`: `useDarkMode()`, `personTone()`/`useTone()` (cores de pessoa no tema atual), `mixHex`, `inkOn()` (branco ou quase preto para um ícone em cima de uma cor de categoria).
- `src/test-utils.ts`: usuários de exemplo, `task()`, `decemberEntries` (a tabela de exemplo da spec 07), `jsonResponse`, `mockFetch` (respostas em ordem), `mockApi` (por rota, `"GET /tasks"`, devolve as chamadas) e `deferred()` (promessa que o teste resolve quando quiser: carregando, resposta fora de ordem).

## Armadilhas

- **Cor de pessoa não é token**: vem do usuário (`color`, `color_bg`) e entra como `style` inline, sempre por `useTone()` (`src/lib/theme.ts`): `tone(u).bg` para fundo, `.fg` para texto, `.solid` para preenchimento e borda. No claro são os valores do banco; no escuro, derivados. Não use `u.color`/`u.color_bg` direto nem crie `--user-a` no CSS.
- **Tema escuro segue o sistema**: os tokens mudam no `@media (prefers-color-scheme: dark)` do `styles.css`. Cor nova entra como token nos dois blocos, nunca fixa. **Não use `var(--text)` como fundo** (no escuro ele é claro): preenchimento forte é `--ink` com texto `--on-ink`. Nos testes, `useDarkMode()` lê `matchMedia`; sem stub fica no claro.
- **`VITE_API_URL` no deploy vem do CI** (output `HttpApiUrl` do stack); `.env.production` não tem a URL de propósito. `.env.development` aponta para o backend local.
- **`VITE_VAPID_PUBLIC_KEY` no deploy vem do CI** (SSM do stage). Local: crie `frontend/.env.development.local` (ignorado pelo git) com `VITE_VAPID_PUBLIC_KEY=...` (`aws ssm get-parameter --name /casinha/dev/vapid-public-key --query Parameter.Value --output text`). Sem ela, "Ativar avisos" falha. Nos testes, a chave de exemplo está no `test.env` do `vite.config.ts`.
- **A CSP é injetada só no build** (`cspOnBuild` em `vite.config.ts`): `img-src 'self' data:` e `connect-src` só para `execute-api` de `sa-east-1`. Asset de CDN ou outra API exige mudar a política.
- **`test-setup.ts` limpa `localStorage` e desfaz `vi.stubGlobal`** depois de cada teste; teste que depende de sessão precisa criá-la.
- Ícones PNG (`public/*.png`) são gerados a partir de `public/icon.svg` e `icon-maskable.svg`; iOS não aceita SVG no `apple-touch-icon`.
- **Tela que usa pessoas precisa do `UsersProvider`**: nos testes, `<UsersProvider me={userA} initialUsers={users}>` (com `initialUsers` ele não busca).
- **Teste com mais de uma chamada à API usa `mockApi`**: os efeitos de filhos rodam antes dos pais, então a ordem das chamadas não é a da árvore.
- **Teste de data fixa** usa `vi.useFakeTimers({ toFake: ['Date'] })`; falsificar timers trava o `userEvent`.
- O form só manda os campos que valem para a repetição (`toInput` em `TarefaForm.tsx`); o back recusa `weekdays`/`month_day`/`month` fora de lugar.
- O seletor de data é um `<input type="date">` invisível cobrindo o bloco (`.date-pick-input`): é o que abre o seletor nativo no toque, no iOS e no Android.
- **A Home não guarda estado otimista**: toda ação chama a rota e recarrega o dia aberto na hora da resposta (`openDay`, não o da ação; `GET /today` ou `GET /day/:date`). O back decide painel, vez, atrasadas e as ações de cada linha (`actions`, lidas por `actionsOf`; fantasma vem com `ghost` e nenhuma); o front só agrupa (`panelOf`): pendentes e feitas por `assignee`, e em `helped` as feitas por `done_by` de tarefa da outra pessoa (aparecem no painel de quem fez, sem contar no progresso). O cache por dia (`byDay`) mostra o último resultado de um dia enquanto ele recarrega. No `visibilitychange` ela recarrega o dia aberto e, se `todaySP()` não é mais o hoje do back, volta para Hoje: o PWA fica dias no fundo sem recarregar.
- **A janela de projeção existe nos dois lados** (`windowEnd` aqui, `WindowEnd` no back): mudar uma exige mudar a outra.
- Linhas de atrasada da mesma tarefa diferem só pela data: o `aria-label` leva a data ("Marcar X de ontem como feita") para não colidir.
- **A linha tocável é um botão só** (`.row-open`): o `::after` dele cobre a linha inteira e o círculo fica por cima (`z-index`). Dentro de botão não vai `div`: o miolo é todo `span`. Fantasma e feita de tarefa excluída são `div`, sem `.row-open`, e por isso não afundam no toque.
- **O nome dessa linha no leitor de tela é o próprio texto dela.** Dois espaços seguidos em nós separados somem no Chrome ("Feita porvocê"), e o jsdom não mostra: monte o trecho numa string só (`DoneBy`). Nos testes os `span` saem colados ("Louça20 min…"): procure com regex.
- **Folha fecha com animação**: abra/feche pelo `useClosable` (`open`/`close`) e passe `closing` à folha; `close()` só limpa o valor depois de `CLOSE_MS` (0 com `prefers-reduced-motion`). Nos testes, espere o diálogo sumir com `waitFor`. O `Toast` também espera a saída antes do `onDismiss`.
- **Folha nova usa o `Sheet`**: o véu dele (`.sheet-layer::after`) segura os toques por 320 ms, para o segundo de um toque duplo não cair numa ação. É CSS, então os testes clicam sem esperar; ele vale também com `prefers-reduced-motion`.
- **Lista que rola dentro da folha** (`.hours-tasks`): a linha precisa de `flex: none`, senão elas encolhem e o texto de uma cai sobre a outra. O jsdom não mostra.
- **Carregando é skeleton com `role="status"` e `aria-label="Carregando"`** (`SkeletonRows`): os testes procuram por esse rótulo.
- **Animação em quem tem filho `position: fixed` usa `backwards`, nunca `both`**: com a animação em efeito, o elemento vira o bloco de contenção dos fixos dentro dele (botão flutuante, folhas, aviso), que passam a se posicionar pela página. Por isso a `.page-enter` só faz fade, sem `transform`.
- **A lista do Histórico e o cursor dela são um estado só** (`list`): trocar o filtro zera os dois e o erro (`clear`). Com o cursor sobrando, o fim da lista (que aparece, porque as linhas sumiram) pediria mais a partir da posição do filtro anterior. A página que chega depois da troca é descartada (`cur === list`), e a falha dela não vira aviso. O observer é refeito a cada lista, e não a cada cursor: a lista recarregada depois de uma ação pode vir com o mesmo cursor e o fim já à vista. O jsdom não tem `IntersectionObserver`: os testes tocam em "Carregar mais" ou usam um simulado.
- **Animação de entrada é `.row-enter` no mount**: linhas que já estavam na tela não reanimam numa recarga; só as novas (ex.: a feita que acabou de entrar).
- `mockApi` registra `query` (`url.search`); a rota é casada só pelo `pathname`.
- **`beforeinstallprompt` é capturado no `main.tsx`** (`startInstallCapture`): ele dispara uma vez, cedo, antes de o guia montar. O guia lê o estado por `useSyncExternalStore(subscribeInstall, installState)`. Nos testes, ligue e desligue a captura em `beforeEach`/`afterEach`.
- **`Notification.requestPermission()` só dentro do toque**: `enablePush()` chama primeiro, sem `await` antes, e a tela chama `enablePush()` direto no `onClick`. Pedir fora de gesto é recusado (iOS) ou silenciado (Chrome).
- **iOS só tem push no PWA instalado** (standalone, iOS 16.4+): no Safari, `pushSupport()` é `needs-install`. O app instalado tem `localStorage` próprio: sessão e flags de primeira vez começam vazios lá.
- **Desativar não revoga a permissão**: com `granted` e sem inscrição, a linha mostra "Desativados" e o `syncPush()` não reinscreve. O Sair desinscreve e zera `pushAsked`, então o próximo login passa pelo `/avisos` de novo.
- **`disablePush()` lê o token na primeira linha**: o Sair chama sem esperar e limpa a sessão logo em seguida.
- **Navegador simulado nos testes**: `setPlatform`, `setStandalone`, `fakePush` e `fakeSubscription` (`test-utils.ts`). `setNavigator` sobrescreve propriedades do `navigator` só no teste (o `test-setup` desfaz). jsdom não tem `Notification`, `PushManager` nem `serviceWorker`: sem `fakePush`, `pushSupport()` é `unsupported`.
- **Opções de categoria vêm do JSON do back** (`backend/internal/categories/options.json`), importado direto pelo caminho relativo: o `server.fs.allow` do `vite.config.ts` libera essa pasta no dev server. Ícone novo = nome no JSON + entrada em `FACES` (`category-options.ts`) com o **import nomeado** do `lucide-react` (nada de `import *` nem import dinâmico, que trazem a biblioteca inteira); esquecer o `FACES` quebra o teste.
- **Cor de categoria não é token**: entra inline (`cor + '1F'` no fundo, `+ '33'` na borda). As 12 cores são tons médios para valer no claro e no escuro.
- **Tela que mostra categoria precisa do `CategoriesProvider`** nos testes (`<CategoriesProvider initialCategories={categories}>`); sem ele a lista fica vazia e nada quebra. Conta por categoria espera o `loaded`: antes dele, tudo é "Sem categoria". O `CategoryPicker` tem `Link`: precisa de router.
- **`sw.js` é JS puro em `public/`** (vai para a raiz sem passar pelo bundler e sem cache no CloudFront). O teste importa o texto com `?raw` e roda com `new Function('self', ...)`; use `self.clients`/`self.registration`, nunca os globais soltos.

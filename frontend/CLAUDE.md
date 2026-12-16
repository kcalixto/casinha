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
- `src/App.tsx`: rotas; `RequireSession` revalida com `GET /me` ao abrir.
- `src/pages/`: uma tela por arquivo, nomeada como o mockup (`Login`, `Home` = aba Hoje).
- `src/styles.css`: tokens do design system como CSS vars + estilos por tela, em seções comentadas.
- `src/test-utils.ts`: usuários de exemplo, `mockFetch`, `jsonResponse`.

## Armadilhas

- **Cor de pessoa não é token**: vem do usuário (`color`, `color_bg`) e entra como `style` inline. Não crie `--user-a` no CSS.
- **`VITE_API_URL` no deploy vem do CI** (output `HttpApiUrl` do stack); `.env.production` não tem a URL de propósito. `.env.development` aponta para o backend local.
- **A CSP é injetada só no build** (`cspOnBuild` em `vite.config.ts`): `img-src 'self' data:` e `connect-src` só para `execute-api` de `sa-east-1`. Asset de CDN ou outra API exige mudar a política.
- **`test-setup.ts` limpa `localStorage` e desfaz `vi.stubGlobal`** depois de cada teste; teste que depende de sessão precisa criá-la.
- Ícones PNG (`public/*.png`) são gerados a partir de `public/icon.svg` e `icon-maskable.svg`; iOS não aceita SVG no `apple-touch-icon`.
- Sem service worker por enquanto: entra com a feature de web push.

/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

// CSP via <meta> SÓ no build: o dev server precisa de HMR/inline que a
// política bloquearia.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "connect-src 'self' https://*.execute-api.sa-east-1.amazonaws.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data:",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ')

function cspOnBuild(): Plugin {
  return {
    name: 'csp-on-build',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<meta charset="UTF-8" />',
        `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), cspOnBuild()],
  // as opções de categoria vêm do JSON do back (uma lista só): o dev server
  // precisa poder servir esse arquivo fora da raiz do front
  server: { fs: { allow: ['.', '../backend/internal/categories'] } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
    env: {
      VITE_API_URL: 'http://api.test',
      VITE_STAGE: 'dev',
      // chave pública de exemplo (formato VAPID: P-256 sem compressão, base64url)
      VITE_VAPID_PUBLIC_KEY: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
      TZ: 'America/Sao_Paulo',
    },
  },
})

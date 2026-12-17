/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_STAGE: 'dev' | 'prd'
  /** chave VAPID pública (base64url); no deploy vem do CI, local do .env.development.local */
  readonly VITE_VAPID_PUBLIC_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

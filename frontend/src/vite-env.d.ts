/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string
  readonly VITE_STAGE: 'dev' | 'prd'
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

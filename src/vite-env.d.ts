/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `shared` runs the shared Library in dev, without the server's meta stamp. */
  readonly VITE_LIBRARY?: string
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Comma-separated sign-in domains. */
  readonly VITE_SIGN_IN_DOMAINS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/// <reference types="vite/client" />

/** This build's id, compared by the server with the build a tab announces. */
declare const __BUILD_ID__: string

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

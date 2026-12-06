/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ERROR_ENDPOINT?: string;
  readonly VITE_WEB_VITALS_ENDPOINT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

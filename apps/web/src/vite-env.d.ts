/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CONVEX_URL: string;
  /** RevenueCat's public SDK keys (lib/purchases/store.ts); unset means Premium is not on sale there. */
  readonly VITE_REVENUECAT_WEB_KEY?: string;
  readonly VITE_REVENUECAT_APPLE_KEY?: string;
  readonly VITE_REVENUECAT_GOOGLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

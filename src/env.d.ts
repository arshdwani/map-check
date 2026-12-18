/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public site the take-home QR points to (set when building for the booth), e.g. https://example.app/ */
  readonly VITE_PUBLIC_URL?: string;
}

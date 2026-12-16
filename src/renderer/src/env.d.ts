/// <reference types="vite/client" />
import type { SkApi } from '@shared/types';

declare global {
  interface Window {
    sk: SkApi;
  }
}

export {};

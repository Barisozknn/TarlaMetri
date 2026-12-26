/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __TARLAMETRI_BUNDLE_VERSION__: string;

declare module 'shpjs' {
  export function parseZip(
    buffer: ArrayBuffer | Uint8Array,
    whiteList?: string[],
  ): Promise<unknown>;
  export default function shp(
    source: string | ArrayBuffer | Uint8Array,
    whiteList?: string[],
  ): Promise<unknown>;
}

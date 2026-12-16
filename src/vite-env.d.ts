/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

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

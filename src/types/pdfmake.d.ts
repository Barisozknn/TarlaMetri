declare module 'pdfmake/build/pdfmake' {
  export interface PdfMakeOutputDocument {
    getBlob(): Promise<Blob>;
    getBuffer(): Promise<Uint8Array>;
    getBase64(): Promise<string>;
    download(defaultFileName?: string): Promise<void>;
    open(): Promise<void>;
    print(): Promise<void>;
  }

  export interface PdfMakeStatic {
    addVirtualFileSystem(vfs: Record<string, string | { data: string; encoding?: string }>): void;
    vfs?: Record<string, string>;
    createPdf(docDefinition: Record<string, unknown>): PdfMakeOutputDocument;
  }

  const pdfMake: PdfMakeStatic;
  export default pdfMake;
}

declare module 'pdfmake/build/vfs_fonts' {
  const vfs: Record<string, string>;
  export default vfs;
}

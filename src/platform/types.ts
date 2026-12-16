export type OpenedPdf = {
  name: string
  bytes: Uint8Array
  /** Absolute path on disk (desktop only). */
  path?: string
}

export type SaveResult = { saved: true; name: string } | { saved: false }

export interface Platform {
  readonly kind: 'web' | 'tauri'
  /** Show the platform's file picker. Resolves null when the user cancels. */
  openPdf(): Promise<OpenedPdf | null>
  /**
   * Ask where to save, then produce the bytes and write them. The picker is
   * shown before `produce` runs, because browsers only allow a file picker
   * during the user's click.
   */
  savePdf(
    produce: () => Promise<Uint8Array>,
    suggestedName: string,
    originalPath?: string,
  ): Promise<SaveResult>
  /**
   * PDFs that arrive without the picker: drag-and-drop, "Open with…", PWA
   * file handlers. Returns an unsubscribe function.
   */
  onExternalOpen(handler: (pdf: OpenedPdf) => void, onError: (message: string) => void): () => void
}

export class UserFacingError extends Error {}

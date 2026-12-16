// The legacy build carries polyfills for older WebKit (iPadOS, macOS
// WKWebView in Tauri), which the modern build does not support.
import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentProxy,
  type PDFPageProxy,
  type PageViewport,
  type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { markRaw } from 'vue'
import { normalizeRotation, type Rotation } from './coords'

GlobalWorkerOptions.workerSrc = workerUrl

export type { PDFDocumentProxy, PDFPageProxy, PageViewport, RenderTask }

export type PageInfo = {
  index: number
  /** Size as displayed (after /Rotate), in points, at scale 1. */
  width: number
  height: number
  rotation: Rotation
  /** pdf.js page handle. Never made reactive. */
  proxy: PDFPageProxy
}

export class PdfPasswordError extends Error {}

/** Resolve a URL inside our own origin (works under any base path and in Tauri). */
function local(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}pdfjs/${path}`, document.baseURI).href
}

/**
 * Open a PDF with pdf.js. pdf.js transfers (detaches) the buffer it is given
 * to its worker, so it gets a copy: the caller's bytes stay usable for pdf-lib.
 */
export async function loadPdf(bytes: Uint8Array): Promise<{ doc: PDFDocumentProxy; pages: PageInfo[] }> {
  const task = getDocument({
    data: bytes.slice(),
    cMapUrl: local('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: local('standard_fonts/'),
    wasmUrl: local('wasm/'),
    iccUrl: local('iccs/'),
    enableXfa: false,
    stopAtErrors: false,
  })
  let doc: PDFDocumentProxy
  try {
    doc = await task.promise
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new PdfPasswordError()
    throw e
  }
  // Page sizes are needed up front so the scroll height is right before any
  // page renders. getPage() is cheap: it doesn't parse content streams.
  const pages: PageInfo[] = []
  const BATCH = 32
  for (let start = 0; start < doc.numPages; start += BATCH) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(BATCH, doc.numPages - start) }, (_, k) => doc.getPage(start + k + 1)),
    )
    for (const page of batch) pages.push(pageInfo(page))
  }
  return { doc, pages }
}

function pageInfo(page: PDFPageProxy): PageInfo {
  const vp = page.getViewport({ scale: 1 })
  return {
    index: page.pageNumber - 1,
    width: vp.width,
    height: vp.height,
    rotation: normalizeRotation(page.rotate),
    proxy: markRaw(page),
  }
}

/** Largest canvas we create (iOS Safari refuses canvases above ~16.7 MP). */
export const MAX_CANVAS_PIXELS = 16_000_000

/** Device-pixel scale for a page canvas, capped so the canvas stays below the limit. */
export function outputScale(viewport: { width: number; height: number }, dpr: number): number {
  const ideal = Math.max(1, dpr)
  const cap = Math.sqrt(MAX_CANVAS_PIXELS / (viewport.width * viewport.height))
  return Math.min(ideal, cap)
}

export function renderPage(page: PDFPageProxy, canvas: HTMLCanvasElement, scale: number, dpr: number): RenderTask {
  const viewport = page.getViewport({ scale })
  const out = outputScale(viewport, dpr)
  canvas.width = Math.floor(viewport.width * out)
  canvas.height = Math.floor(viewport.height * out)
  return page.render({
    canvas,
    viewport,
    transform: out !== 1 ? [out, 0, 0, out, 0, 0] : undefined,
    background: '#ffffff',
  })
}

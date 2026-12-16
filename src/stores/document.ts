import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import type { Rect } from '../pdf/coords'
import { loadPdf, PdfPasswordError, type PageInfo, type PDFDocumentProxy } from '../pdf/render'
import { inspectPdf, PROTECTED_MESSAGE } from '../pdf/inspect'
import { exportSignedPdf, signedFileName } from '../pdf/export'
import type { OpenedPdf } from '../platform'
import type { Placement, SavedSignature } from '../types'

export class OpenPdfError extends Error {
  override name = 'UserFacingError'
}

/** Image data for a placed signature, kept for the life of the document so
 *  deleting it from the library never breaks the open document. */
type PlacedImage = { png: Uint8Array; url: string; aspect: number }

const MAX_HISTORY = 200
const COALESCE_MS = 800

export const MIN_SCALE = 0.25
export const MAX_SCALE = 5

export const useDocumentStore = defineStore('document', () => {
  const name = ref<string | null>(null)
  const path = ref<string | undefined>(undefined)
  /** Original bytes, never modified and never handed to pdf.js. */
  const bytes = shallowRef<Uint8Array | null>(null)
  const pdf = shallowRef<PDFDocumentProxy | null>(null)
  const pages = shallowRef<PageInfo[]>([])
  const hasDigitalSignatures = ref(false)
  const loading = ref(false)
  /** Changes on every open, so views can remount for a new document. */
  const docId = ref(0)

  const scale = ref(1)
  const placements = ref<Placement[]>([])
  const selectedId = ref<string | null>(null)
  /** Signature waiting to be placed with the next click on a page. */
  const armedSignatureId = ref<string | null>(null)
  const images = shallowRef(new Map<string, PlacedImage>())

  const undoStack = shallowRef<Placement[][]>([])
  const redoStack = shallowRef<Placement[][]>([])
  let lastCoalesce: { key: string; at: number } | null = null
  /** Placements as of the last open/save, to know if there is unsaved work. */
  let savedSnapshot = '[]'
  const dirty = computed(() => JSON.stringify(placements.value) !== savedSnapshot)

  const isOpen = computed(() => pdf.value !== null)
  const canUndo = computed(() => undoStack.value.length > 0)
  const canRedo = computed(() => redoStack.value.length > 0)
  const suggestedName = computed(() => signedFileName(name.value ?? 'document.pdf'))

  async function open(file: OpenedPdf) {
    loading.value = true
    try {
      const check = await inspectPdf(file.bytes)
      if (!check.ok) throw new OpenPdfError(check.message)
      let loaded
      try {
        loaded = await loadPdf(file.bytes)
      } catch (e) {
        if (e instanceof PdfPasswordError) throw new OpenPdfError(PROTECTED_MESSAGE)
        throw new OpenPdfError(`"${file.name}" couldn't be opened. It may be damaged or not a PDF.`)
      }
      close()
      name.value = file.name
      path.value = file.path
      bytes.value = markRaw(file.bytes)
      pdf.value = markRaw(loaded.doc)
      pages.value = loaded.pages
      hasDigitalSignatures.value = check.hasDigitalSignatures
      docId.value++
    } finally {
      loading.value = false
    }
  }

  function close() {
    void pdf.value?.loadingTask.destroy()
    for (const img of images.value.values()) URL.revokeObjectURL(img.url)
    pdf.value = null
    pages.value = []
    bytes.value = null
    name.value = null
    path.value = undefined
    hasDigitalSignatures.value = false
    placements.value = []
    selectedId.value = null
    armedSignatureId.value = null
    images.value = new Map()
    undoStack.value = []
    redoStack.value = []
    lastCoalesce = null
    savedSnapshot = '[]'
  }

  // ---- history ----------------------------------------------------------

  function snapshot(): Placement[] {
    return placements.value.map((p) => ({ ...p }))
  }

  /** Record the current state before a change. Changes with the same
   *  coalesce key in quick succession (keyboard nudges) share one entry. */
  function record(coalesceKey?: string) {
    const now = Date.now()
    if (coalesceKey && lastCoalesce?.key === coalesceKey && now - lastCoalesce.at < COALESCE_MS) {
      lastCoalesce.at = now
      return
    }
    lastCoalesce = coalesceKey ? { key: coalesceKey, at: now } : null
    undoStack.value = [...undoStack.value.slice(-(MAX_HISTORY - 1)), snapshot()]
    redoStack.value = []
  }

  function undo() {
    const prev = undoStack.value.at(-1)
    if (!prev) return
    undoStack.value = undoStack.value.slice(0, -1)
    redoStack.value = [...redoStack.value, snapshot()]
    placements.value = prev
    lastCoalesce = null
    if (selectedId.value && !prev.some((p) => p.id === selectedId.value)) selectedId.value = null
  }

  function redo() {
    const next = redoStack.value.at(-1)
    if (!next) return
    redoStack.value = redoStack.value.slice(0, -1)
    undoStack.value = [...undoStack.value, snapshot()]
    placements.value = next
    lastCoalesce = null
    if (selectedId.value && !next.some((p) => p.id === selectedId.value)) selectedId.value = null
  }

  // ---- placements -------------------------------------------------------

  async function ensureImage(sig: SavedSignature) {
    if (images.value.has(sig.id)) return
    const png = new Uint8Array(await sig.png.arrayBuffer())
    const url = URL.createObjectURL(new Blob([png], { type: 'image/png' }))
    const next = new Map(images.value)
    next.set(sig.id, { png, url, aspect: sig.heightPx / sig.widthPx })
    images.value = next
  }

  async function place(sig: SavedSignature, pageIndex: number, rect: Rect): Promise<Placement> {
    await ensureImage(sig)
    record()
    const p: Placement = { id: crypto.randomUUID(), signatureId: sig.id, pageIndex, ...rect }
    placements.value = [...placements.value, p]
    selectedId.value = p.id
    return p
  }

  function update(id: string, rect: Rect, coalesceKey?: string) {
    const cur = placements.value.find((p) => p.id === id)
    if (!cur) return
    if (cur.x === rect.x && cur.y === rect.y && cur.width === rect.width && cur.height === rect.height) return
    record(coalesceKey)
    placements.value = placements.value.map((p) => (p.id === id ? { ...p, ...rect } : p))
  }

  function remove(id: string) {
    if (!placements.value.some((p) => p.id === id)) return
    record()
    placements.value = placements.value.filter((p) => p.id !== id)
    if (selectedId.value === id) selectedId.value = null
  }

  function duplicate(id: string, rect: Rect): Placement | null {
    const src = placements.value.find((p) => p.id === id)
    if (!src) return null
    record()
    const p: Placement = { ...src, ...rect, id: crypto.randomUUID() }
    placements.value = [...placements.value, p]
    selectedId.value = p.id
    return p
  }

  function imageFor(signatureId: string): PlacedImage | undefined {
    return images.value.get(signatureId)
  }

  // ---- view -------------------------------------------------------------

  function setScale(s: number) {
    scale.value = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(s * 1000) / 1000))
  }

  // ---- export -----------------------------------------------------------

  async function exportBytes(): Promise<Uint8Array> {
    if (!bytes.value) throw new Error('No document is open.')
    const used = new Set(placements.value.map((p) => p.signatureId))
    const imgs = [...used].map((id) => {
      const img = images.value.get(id)
      if (!img) throw new Error('A placed signature image is missing.')
      return { id, png: img.png }
    })
    return exportSignedPdf(bytes.value, placements.value, imgs)
  }

  function markSaved() {
    savedSnapshot = JSON.stringify(placements.value)
    // Force `dirty` to re-evaluate.
    placements.value = [...placements.value]
  }

  return {
    name,
    path,
    pdf,
    pages,
    hasDigitalSignatures,
    loading,
    docId,
    scale,
    placements,
    selectedId,
    armedSignatureId,
    dirty,
    isOpen,
    canUndo,
    canRedo,
    suggestedName,
    open,
    close,
    undo,
    redo,
    place,
    update,
    remove,
    duplicate,
    imageFor,
    setScale,
    exportBytes,
    markSaved,
  }
})

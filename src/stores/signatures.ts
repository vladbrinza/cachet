import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { createStore, get, set, type UseStore } from 'idb-keyval'
import { MAX_SIGNATURES, type SavedSignature } from '../types'
import { requestPersistentStorage } from '../utils/persistStorage'

const KEY = 'signatures.v1'
let db: UseStore | null = null
const idb = () => (db ??= createStore('pdf-sign', 'kv')) // pre-rename name; keep it, or saved signatures are lost

export class SignatureLimitError extends Error {
  override name = 'UserFacingError'
}

export const useSignaturesStore = defineStore('signatures', () => {
  const list = ref<SavedSignature[]>([])
  const urls = new Map<string, string>()
  const loaded = ref(false)
  /** Set when IndexedDB is unavailable (e.g. some private-browsing modes). */
  const persistError = ref<string | null>(null)
  /** The browser didn't agree to keep storage, so it may clear the signatures. */
  const storageAtRisk = ref(false)

  const sorted = computed(() => [...list.value].sort((a, b) => a.order - b.order))
  const canAdd = computed(() => list.value.length < MAX_SIGNATURES)

  function urlFor(id: string): string | undefined {
    let url = urls.get(id)
    if (!url) {
      const sig = list.value.find((s) => s.id === id)
      if (!sig) return undefined
      url = URL.createObjectURL(sig.png)
      urls.set(id, url)
    }
    return url
  }

  async function persist() {
    try {
      // Plain objects only: structured clone can't copy reactive proxies.
      await set(KEY, list.value.map((s) => ({ ...s })), idb())
      persistError.value = null
    } catch {
      persistError.value =
        "Signatures can't be stored on this device (storage is blocked or full). They'll be lost when you close the app."
      throw new Error(persistError.value)
    }
  }

  async function load() {
    try {
      const raw = await get<SavedSignature[]>(KEY, idb())
      list.value = Array.isArray(raw) ? raw.filter((s) => s && s.png instanceof Blob) : []
      // Users who saved signatures before we asked, or who have since installed the app.
      if (list.value.length) void keepStorage()
    } catch {
      persistError.value = "Saved signatures couldn't be loaded: this browser is blocking storage."
    } finally {
      loaded.value = true
    }
  }

  async function keepStorage() {
    storageAtRisk.value = !(await requestPersistentStorage())
  }

  function nextName(): string {
    const taken = new Set(list.value.map((s) => s.name))
    for (let n = 1; ; n++) if (!taken.has(`Signature ${n}`)) return `Signature ${n}`
  }

  async function add(input: { png: Blob; widthPx: number; heightPx: number }): Promise<SavedSignature> {
    if (!canAdd.value) {
      throw new SignatureLimitError(`You can keep up to ${MAX_SIGNATURES} signatures. Delete one to add another.`)
    }
    const sig: SavedSignature = {
      id: crypto.randomUUID(),
      name: nextName(),
      png: input.png,
      widthPx: input.widthPx,
      heightPx: input.heightPx,
      createdAt: Date.now(),
      order: list.value.reduce((m, s) => Math.max(m, s.order), -1) + 1,
    }
    list.value = [...list.value, sig]
    await persist()
    void keepStorage()
    return sig
  }

  async function rename(id: string, name: string) {
    const trimmed = name.trim().slice(0, 60)
    if (!trimmed) return
    list.value = list.value.map((s) => (s.id === id ? { ...s, name: trimmed } : s))
    await persist()
  }

  async function remove(id: string) {
    list.value = list.value.filter((s) => s.id !== id)
    const url = urls.get(id)
    if (url) URL.revokeObjectURL(url)
    urls.delete(id)
    await persist()
  }

  /** Move a signature up (-1) or down (+1) in the list. */
  async function move(id: string, delta: -1 | 1) {
    const order = sorted.value.map((s) => s.id)
    const i = order.indexOf(id)
    const j = i + delta
    if (i < 0 || j < 0 || j >= order.length) return
    ;[order[i], order[j]] = [order[j]!, order[i]!]
    list.value = list.value.map((s) => ({ ...s, order: order.indexOf(s.id) }))
    await persist()
  }

  return { list, sorted, canAdd, loaded, persistError, storageAtRisk, urlFor, load, add, rename, remove, move }
})

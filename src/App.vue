<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useDocumentStore } from './stores/document'
import { useSignaturesStore } from './stores/signatures'
import { getPlatform, type OpenedPdf } from './platform'
import { confirmDialog, describeError, notify } from './notify'
import Icon from './components/Icon.vue'
import SignatureTray from './components/SignatureTray.vue'
import SignaturePad from './components/SignaturePad.vue'
import PdfViewer from './components/PdfViewer.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import Notices from './components/Notices.vue'

const doc = useDocumentStore()
const sigs = useSignaturesStore()

const padOpen = ref(false)
const saving = ref(false)
const viewer = ref<InstanceType<typeof PdfViewer>>()

const zoomLabel = computed(() => `${Math.round(doc.scale * 100)}%`)
const pageLabel = computed(() => (doc.isOpen ? `${viewer.value?.currentPage ?? 1} / ${doc.pages.length}` : ''))

// ---- open / save -----------------------------------------------------------

async function confirmDiscard(): Promise<boolean> {
  if (!doc.dirty) return true
  return confirmDialog({
    title: 'Discard unsaved signatures?',
    body: `The signatures you placed on “${doc.name}” haven't been saved yet.`,
    confirmLabel: 'Discard',
    danger: true,
  })
}

async function load(file: OpenedPdf) {
  if (!(await confirmDiscard())) return
  try {
    await doc.open(file)
  } catch (e) {
    notify('error', describeError(e, `"${file.name}" couldn't be opened.`))
  }
}

async function openFile() {
  try {
    const platform = await getPlatform()
    if (!(await confirmDiscard())) return
    const file = await platform.openPdf()
    if (!file) return
    doc.markSaved() // discard was confirmed above; don't ask twice
    await doc.open(file)
  } catch (e) {
    notify('error', describeError(e, "The file couldn't be opened."))
  }
}

async function save() {
  if (!doc.isOpen || saving.value) return
  if (!doc.placements.length) {
    notify('info', 'Place a signature on the document before saving.')
    return
  }
  if (doc.hasDigitalSignatures) {
    const ok = await confirmDialog({
      title: 'This PDF is digitally signed',
      body: 'Saving a changed copy will invalidate the existing digital signatures in it. The original file is not changed.',
      confirmLabel: 'Save anyway',
    })
    if (!ok) return
  }
  saving.value = true
  try {
    const platform = await getPlatform()
    const result = await platform.savePdf(() => doc.exportBytes(), doc.suggestedName, doc.path)
    if (result.saved) {
      doc.markSaved()
      notify('success', `Saved “${result.name}”.`)
    }
  } catch (e) {
    notify('error', describeError(e, "The signed PDF couldn't be saved."))
  } finally {
    saving.value = false
  }
}

function onSignatureSaved(id: string) {
  if (doc.isOpen) {
    doc.armedSignatureId = id
    doc.selectedId = null
  }
}

// ---- zoom ------------------------------------------------------------------

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]
function zoom(dir: 1 | -1) {
  const s = doc.scale
  const next = dir > 0 ? ZOOM_STEPS.find((z) => z > s + 0.001) : [...ZOOM_STEPS].reverse().find((z) => z < s - 0.001)
  if (next) doc.setScale(next)
}

// ---- keyboard shortcuts ----------------------------------------------------

function isTyping(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
}

function onKey(e: KeyboardEvent) {
  if (isTyping(e.target) || document.querySelector('dialog[open]')) return
  const mod = e.metaKey || e.ctrlKey
  const k = e.key.toLowerCase()
  if (mod && k === 'z' && !e.shiftKey) {
    e.preventDefault()
    doc.undo()
  } else if (mod && ((k === 'z' && e.shiftKey) || k === 'y')) {
    e.preventDefault()
    doc.redo()
  } else if (mod && k === 'o') {
    e.preventDefault()
    void openFile()
  } else if (mod && k === 's') {
    e.preventDefault()
    void save()
  } else if (mod && (k === '=' || k === '+')) {
    e.preventDefault()
    zoom(1)
  } else if (mod && k === '-') {
    e.preventDefault()
    zoom(-1)
  } else if (mod && k === '0') {
    e.preventDefault()
    doc.setScale(1)
  } else if (k === 'escape') {
    doc.armedSignatureId = null
    doc.selectedId = null
  }
}

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (doc.dirty) e.preventDefault()
}

let stopExternal: (() => void) | undefined

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('beforeunload', onBeforeUnload)
  void sigs.load()
  const platform = await getPlatform()
  stopExternal = platform.onExternalOpen(load, (msg) => notify('error', msg))
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', onBeforeUnload)
  stopExternal?.()
})
</script>

<template>
  <div class="app">
    <header class="toolbar">
      <div class="group">
        <button type="button" class="btn" title="Open a PDF (Ctrl/⌘ O)" @click="openFile">
          <Icon name="open" :size="18" /> <span class="label">Open</span>
        </button>
      </div>

      <div class="title" :title="doc.name ?? undefined">
        <template v-if="doc.isOpen">
          <span class="name">{{ doc.name }}</span>
          <span class="pages" aria-live="off">{{ pageLabel }}</span>
        </template>
        <span v-else class="brand">Cachet</span>
      </div>

      <div class="group" role="group" aria-label="Zoom">
        <button type="button" class="icon-btn" aria-label="Zoom out" title="Zoom out (Ctrl/⌘ −)" :disabled="!doc.isOpen" @click="zoom(-1)">
          <Icon name="minus" />
        </button>
        <button
          type="button"
          class="zoom-label"
          :disabled="!doc.isOpen"
          aria-label="Reset zoom to 100%"
          title="Actual size (Ctrl/⌘ 0)"
          data-testid="zoom-label"
          @click="doc.setScale(1)"
        >
          {{ zoomLabel }}
        </button>
        <button type="button" class="icon-btn" aria-label="Zoom in" title="Zoom in (Ctrl/⌘ +)" :disabled="!doc.isOpen" @click="zoom(1)">
          <Icon name="plus" />
        </button>
        <button type="button" class="icon-btn" aria-label="Fit width" title="Fit width" :disabled="!doc.isOpen" @click="viewer?.fitWidth()">
          <Icon name="fit" />
        </button>
      </div>

      <div class="group" role="group" aria-label="History">
        <button type="button" class="icon-btn" aria-label="Undo" title="Undo (Ctrl/⌘ Z)" :disabled="!doc.canUndo" @click="doc.undo()">
          <Icon name="undo" />
        </button>
        <button type="button" class="icon-btn" aria-label="Redo" title="Redo (Ctrl/⌘ ⇧ Z)" :disabled="!doc.canRedo" @click="doc.redo()">
          <Icon name="redo" />
        </button>
      </div>

      <button type="button" class="btn primary" title="Save a signed copy (Ctrl/⌘ S)" :disabled="!doc.isOpen || saving" @click="save">
        <Icon name="save" :size="18" /> <span class="label">{{ saving ? 'Saving…' : 'Save signed copy' }}</span>
      </button>
    </header>

    <div class="body">
      <aside class="side">
        <SignatureTray @new="padOpen = true" />
      </aside>
      <main class="main">
        <PdfViewer v-if="doc.isOpen" :key="doc.docId" ref="viewer" />
        <div v-else class="empty">
          <div class="drop">
            <Icon name="pen" :size="36" />
            <h1>Sign a PDF</h1>
            <p>Open a PDF, place your signature anywhere, and save a signed copy.</p>
            <button type="button" class="btn primary big" :disabled="doc.loading" @click="openFile">
              {{ doc.loading ? 'Opening…' : 'Open a PDF' }}
            </button>
            <p class="hint">…or drop a PDF anywhere in this window.</p>
            <p class="privacy">Everything happens on this device. Your files are never uploaded.</p>
            <p class="legal">
              <a href="./third-party-licenses.txt" target="_blank" rel="noopener">Open-source licenses</a>
            </p>
          </div>
        </div>
      </main>
    </div>

    <SignaturePad v-if="padOpen" @close="padOpen = false" @saved="onSignatureSaved" />
    <ConfirmDialog />
    <Notices />
  </div>
</template>

<style scoped>
.app {
  height: 100dvh;
  display: flex;
  flex-direction: column;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px max(12px, env(safe-area-inset-right)) 8px max(12px, env(safe-area-inset-left));
  padding-top: max(8px, env(safe-area-inset-top));
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  min-height: 52px;
}
.group {
  display: flex;
  align-items: center;
  gap: 2px;
}
.title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 0 6px;
}
.name {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 0.92rem;
}
.pages {
  color: var(--muted);
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.brand {
  font-weight: 700;
  letter-spacing: -0.01em;
}
.zoom-label {
  min-width: 56px;
  border: none;
  background: none;
  color: var(--text);
  font: inherit;
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  padding: 6px 4px;
  border-radius: 6px;
  cursor: pointer;
}
.zoom-label:hover:not(:disabled) {
  background: var(--hover);
}
.zoom-label:disabled {
  color: var(--muted);
  cursor: default;
}
.body {
  flex: 1;
  min-height: 0;
  display: flex;
}
.side {
  width: 240px;
  flex: none;
  border-right: 1px solid var(--border);
  background: var(--side-bg);
  overflow-y: auto;
}
.main {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.empty {
  height: 100%;
  display: grid;
  place-items: center;
  padding: 24px;
  background: var(--canvas-bg);
}
.drop {
  text-align: center;
  max-width: 420px;
  padding: 40px 32px;
  border: 2px dashed var(--border-strong);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
}
.drop h1 {
  margin: 12px 0 6px;
  font-size: 1.4rem;
}
.drop p {
  margin: 0 0 18px;
  color: var(--muted);
  line-height: 1.45;
}
.drop .hint {
  margin: 14px 0 0;
  font-size: 0.85rem;
}
.drop .privacy {
  margin: 18px 0 0;
  font-size: 0.78rem;
}
.drop .legal {
  margin: 6px 0 0;
  font-size: 0.78rem;
}
.drop .legal a {
  color: inherit;
}

@media (max-width: 760px) {
  .body {
    flex-direction: column-reverse;
  }
  .side {
    width: auto;
    border-right: none;
    border-top: 1px solid var(--border);
    max-height: 40vh;
    padding-bottom: env(safe-area-inset-bottom);
  }
  .toolbar .label {
    display: none;
  }
  .toolbar {
    gap: 4px;
  }
}
</style>

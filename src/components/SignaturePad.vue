<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { drawAll, drawStroke, BASE_LINE_WIDTH, type Stroke } from '../pdf/ink'
import { trimCanvas } from '../utils/trimCanvas'
import { INK, type InkColor } from '../types'
import { useSignaturesStore } from '../stores/signatures'
import { describeError, notify } from '../notify'
import Icon from './Icon.vue'

const emit = defineEmits<{ close: []; saved: [id: string] }>()
const store = useSignaturesStore()

/** Stored PNG is rendered at this multiple of the on-screen drawing size. */
const EXPORT_SCALE = 3

const dialog = ref<HTMLDialogElement>()
const canvas = ref<HTMLCanvasElement>()
const strokes = ref<Stroke[]>([])
const color = ref<InkColor>('black')
const saving = ref(false)

let ctx: CanvasRenderingContext2D | null = null
let cssW = 0
let cssH = 0
let active: { id: number; stroke: Stroke } | null = null
/** Once an Apple Pencil (or any pen) is seen, ignore touches: palm rejection. */
let penSeen = false
let resizeObs: ResizeObserver | null = null

function setup() {
  const c = canvas.value
  if (!c) return
  const r = c.getBoundingClientRect()
  cssW = r.width
  cssH = r.height
  const dpr = window.devicePixelRatio || 1
  c.width = Math.round(cssW * dpr)
  c.height = Math.round(cssH * dpr)
  ctx = c.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  redraw()
}

function redraw() {
  if (!ctx) return
  ctx.clearRect(0, 0, cssW, cssH)
  drawAll(ctx, strokes.value, INK[color.value])
}

function point(e: PointerEvent) {
  const r = canvas.value!.getBoundingClientRect()
  const p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5
  return { x: e.clientX - r.left, y: e.clientY - r.top, p }
}

function onDown(e: PointerEvent) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (e.pointerType === 'pen') penSeen = true
  if (e.pointerType === 'touch' && penSeen) return
  if (active) return
  e.preventDefault()
  canvas.value!.setPointerCapture(e.pointerId)
  const stroke: Stroke = [point(e)]
  strokes.value.push(stroke)
  active = { id: e.pointerId, stroke }
}

function onMove(e: PointerEvent) {
  if (!active || e.pointerId !== active.id || !ctx) return
  e.preventDefault()
  const events = e.getCoalescedEvents?.() ?? [e]
  const s = active.stroke
  const from = s.length
  for (const ev of events.length ? events : [e]) {
    const pt = point(ev)
    const last = s[s.length - 1]!
    if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.75) s.push(pt)
  }
  if (s.length > from) {
    ctx.strokeStyle = INK[color.value]
    ctx.fillStyle = INK[color.value]
    drawStroke(ctx, s, Math.max(1, from), false)
  }
}

function onUp(e: PointerEvent) {
  if (!active || e.pointerId !== active.id) return
  active = null
  // Re-trigger reactivity for the mutated array and complete the tail.
  strokes.value = [...strokes.value]
  redraw()
}

function clear() {
  strokes.value = []
  redraw()
}

function undoStroke() {
  strokes.value = strokes.value.slice(0, -1)
  redraw()
}

watch(color, redraw)

async function save() {
  if (!strokes.value.length || saving.value) return
  saving.value = true
  try {
    const out = document.createElement('canvas')
    out.width = Math.round(cssW * EXPORT_SCALE)
    out.height = Math.round(cssH * EXPORT_SCALE)
    const octx = out.getContext('2d')
    if (!octx) throw new Error('Canvas is not available.')
    octx.setTransform(EXPORT_SCALE, 0, 0, EXPORT_SCALE, 0, 0)
    drawAll(octx, strokes.value, INK[color.value])
    const trimmed = trimCanvas(out, Math.ceil(BASE_LINE_WIDTH * EXPORT_SCALE))
    if (!trimmed) return
    const png = await new Promise<Blob>((resolve, reject) =>
      trimmed.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed.'))), 'image/png'),
    )
    const sig = await store.add({ png, widthPx: trimmed.width, heightPx: trimmed.height })
    emit('saved', sig.id)
    emit('close')
  } catch (e) {
    notify('error', describeError(e, "The signature couldn't be saved."))
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  dialog.value?.showModal()
  await nextTick()
  setup()
  resizeObs = new ResizeObserver(() => setup())
  if (canvas.value) resizeObs.observe(canvas.value)
})

onBeforeUnmount(() => resizeObs?.disconnect())
</script>

<template>
  <dialog ref="dialog" class="pad-dialog" aria-labelledby="pad-title" @cancel.prevent="emit('close')">
    <form method="dialog" class="pad" @submit.prevent="save">
      <header class="pad-head">
        <h2 id="pad-title">Draw your signature</h2>
        <button type="button" class="icon-btn" aria-label="Close" @click="emit('close')">
          <Icon name="close" />
        </button>
      </header>

      <div class="pad-surface">
        <canvas
          ref="canvas"
          class="pad-canvas"
          aria-label="Signature drawing area. Draw with a mouse, finger or pen."
          role="img"
          data-testid="signature-canvas"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="onUp"
          @lostpointercapture="onUp"
        />
        <div class="pad-baseline" aria-hidden="true"></div>
        <p v-if="!strokes.length" class="pad-hint" aria-hidden="true">Sign here</p>
      </div>

      <div class="pad-tools">
        <fieldset class="ink">
          <legend class="sr-only">Ink colour</legend>
          <label v-for="c in (['black', 'blue'] as const)" :key="c" class="swatch" :title="c === 'black' ? 'Black' : 'Dark blue'">
            <input v-model="color" type="radio" name="ink" :value="c" />
            <span class="dot" :style="{ background: INK[c] }"></span>
            <span class="swatch-label">{{ c === 'black' ? 'Black' : 'Dark blue' }}</span>
          </label>
        </fieldset>
        <div class="spacer"></div>
        <button type="button" class="btn" :disabled="!strokes.length" @click="undoStroke">
          <Icon name="undo" :size="16" /> Undo stroke
        </button>
        <button type="button" class="btn" :disabled="!strokes.length" @click="clear">Clear</button>
      </div>

      <footer class="pad-foot">
        <button type="button" class="btn" @click="emit('close')">Cancel</button>
        <button type="submit" class="btn primary" :disabled="!strokes.length || saving">Save signature</button>
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
.pad-dialog {
  border: none;
  border-radius: 14px;
  padding: 0;
  width: min(680px, calc(100vw - 24px));
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-lg);
}
.pad-dialog::backdrop {
  background: rgb(0 0 0 / 0.45);
}
.pad {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
}
.pad-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.pad-head h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 600;
}
.pad-surface {
  position: relative;
  height: clamp(180px, 34vh, 260px);
  border-radius: 10px;
  background: #fff;
  border: 1px solid var(--border);
  overflow: hidden;
}
.pad-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: crosshair;
  z-index: 1;
}
.pad-baseline {
  position: absolute;
  left: 8%;
  right: 8%;
  bottom: 28%;
  border-bottom: 1.5px dashed #c9cdd4;
}
.pad-hint {
  position: absolute;
  left: 8%;
  bottom: calc(28% + 6px);
  margin: 0;
  color: #9aa1ab;
  font-size: 0.85rem;
  user-select: none;
}
.pad-tools,
.pad-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.pad-foot {
  justify-content: flex-end;
}
.spacer {
  flex: 1;
}
.ink {
  border: none;
  padding: 0;
  margin: 0;
  display: flex;
  gap: 6px;
}
.swatch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  cursor: pointer;
  font-size: 0.85rem;
}
.swatch:has(input:checked) {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.swatch:has(input:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.swatch input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 1px solid rgb(255 255 255 / 0.3);
}
</style>

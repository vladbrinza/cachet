<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  clampRect,
  pdfRectToViewportRect,
  resizeFromCorner,
  viewportRectToPdfRect,
  type Corner,
  type Rect,
  type ViewportLike,
} from '../pdf/coords'
import { useDocumentStore } from '../stores/document'
import type { Placement } from '../types'
import Icon from './Icon.vue'

const props = defineProps<{ placement: Placement; viewport: ViewportLike; scale: number }>()
const doc = useDocumentStore()

const root = ref<HTMLElement>()
/** Rect in viewport px while a drag/resize is in progress. */
const live = ref<Rect | null>(null)

const selected = computed(() => doc.selectedId === props.placement.id)
const image = computed(() => doc.imageFor(props.placement.signatureId))
const committed = computed(() => pdfRectToViewportRect(props.viewport, props.placement))
const rect = computed(() => live.value ?? committed.value)
const bounds = computed(() => ({ width: props.viewport.width, height: props.viewport.height }))
/** Smallest visual width: 24pt. */
const minWidth = computed(() => 24 * props.scale)

const style = computed(() => ({
  left: `${rect.value.x}px`,
  top: `${rect.value.y}px`,
  width: `${rect.value.width}px`,
  height: `${rect.value.height}px`,
}))
/** Put the action bar below the signature when it's close to the page top. */
const barBelow = computed(() => rect.value.y < 44)

function commit(r: Rect, coalesceKey?: string) {
  doc.update(props.placement.id, viewportRectToPdfRect(props.viewport, r), coalesceKey)
}

function select() {
  doc.selectedId = props.placement.id
  doc.armedSignatureId = null
}

// ---- pointer: move & resize ----------------------------------------------

type Gesture = { id: number; kind: 'move' | Corner; sx: number; sy: number; start: Rect; moved: boolean }
let gesture: Gesture | null = null

function begin(e: PointerEvent, kind: Gesture['kind']) {
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (gesture) return
  e.preventDefault()
  e.stopPropagation()
  select()
  root.value?.focus({ preventScroll: true })
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  gesture = { id: e.pointerId, kind, sx: e.clientX, sy: e.clientY, start: { ...committed.value }, moved: false }
}

function move(e: PointerEvent) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  e.preventDefault()
  const dx = e.clientX - g.sx
  const dy = e.clientY - g.sy
  if (!g.moved && Math.hypot(dx, dy) < 3) return
  g.moved = true
  live.value =
    g.kind === 'move'
      ? clampRect({ ...g.start, x: g.start.x + dx, y: g.start.y + dy }, bounds.value)
      : resizeFromCorner(g.start, g.kind, dx, dy, minWidth.value, bounds.value)
}

function end(e: PointerEvent) {
  const g = gesture
  if (!g || e.pointerId !== g.id) return
  gesture = null
  if (g.moved && live.value) commit(live.value)
  live.value = null
}

// ---- keyboard ---------------------------------------------------------------

function onKey(e: KeyboardEvent) {
  const step = (e.shiftKey ? 10 : 1) * props.scale // 1pt / 10pt
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  }
  const d = arrows[e.key]
  if (d && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault()
    const r = committed.value
    commit(clampRect({ ...r, x: r.x + d[0], y: r.y + d[1] }, bounds.value), `nudge:${props.placement.id}`)
    return
  }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    remove()
  } else if ((e.key === 'd' || e.key === 'D') && (e.metaKey || e.ctrlKey)) {
    e.preventDefault()
    duplicate()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    doc.selectedId = null
    root.value?.blur()
  }
}

function remove() {
  doc.remove(props.placement.id)
}

function duplicate() {
  const r = committed.value
  const off = 14 * props.scale
  let next = { ...r, x: r.x + off, y: r.y + off }
  // If there's no room down-right, go up-left instead.
  if (next.x + next.width > bounds.value.width || next.y + next.height > bounds.value.height) {
    next = { ...r, x: r.x - off, y: r.y - off }
  }
  const p = doc.duplicate(props.placement.id, viewportRectToPdfRect(props.viewport, clampRect(next, bounds.value)))
  if (p) focusPlacement(p.id)
}

function focusPlacement(id: string) {
  void nextTick(() => {
    document.querySelector<HTMLElement>(`[data-placement-id="${id}"]`)?.focus({ preventScroll: true })
  })
}

// Keep keyboard focus on the item when it's (re)selected from elsewhere,
// including right after it is placed, so the keyboard can act on it at once.
function focusIfSelected() {
  if (selected.value && document.activeElement !== root.value) root.value?.focus({ preventScroll: true })
}
watch(selected, focusIfSelected)
onMounted(focusIfSelected)

const corners: Corner[] = ['nw', 'ne', 'sw', 'se']
</script>

<template>
  <div
    ref="root"
    class="placed"
    :class="{ selected, dragging: !!live }"
    :style="style"
    tabindex="0"
    role="group"
    :aria-label="`Signature on page ${placement.pageIndex + 1}. Arrow keys move it, Shift for bigger steps, Delete removes it.`"
    :data-placement-id="placement.id"
    data-testid="placed-signature"
    @pointerdown="begin($event, 'move')"
    @pointermove="move"
    @pointerup="end"
    @pointercancel="end"
    @lostpointercapture="end"
    @keydown="onKey"
    @focus="select"
    @click.stop
  >
    <img v-if="image" :src="image.url" alt="" draggable="false" />
    <template v-if="selected">
      <span
        v-for="c in corners"
        :key="c"
        class="handle"
        :class="c"
        aria-hidden="true"
        @pointerdown="begin($event, c)"
        @pointermove="move"
        @pointerup="end"
        @pointercancel="end"
      ></span>
      <div v-if="!live" class="bar" :class="{ below: barBelow }" @pointerdown.stop>
        <button type="button" class="bar-btn" aria-label="Duplicate signature" title="Duplicate (Ctrl/⌘ D)" @click.stop="duplicate">
          <Icon name="copy" :size="16" />
        </button>
        <button type="button" class="bar-btn danger" aria-label="Delete signature" title="Delete (Del)" @click.stop="remove">
          <Icon name="trash" :size="16" />
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.placed {
  position: absolute;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  outline: none;
  border-radius: 2px;
}
.placed:hover {
  box-shadow: 0 0 0 1px rgb(37 99 235 / 0.45);
}
.placed.selected {
  box-shadow: 0 0 0 1.5px var(--accent);
}
.placed:focus-visible {
  box-shadow: 0 0 0 1.5px var(--accent), 0 0 0 4px var(--accent-soft);
}
.placed.dragging {
  cursor: grabbing;
}
.placed img {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  -webkit-user-drag: none;
}
.handle {
  position: absolute;
  width: 14px;
  height: 14px;
  background: #fff;
  border: 2px solid var(--accent);
  border-radius: 50%;
  touch-action: none;
}
/* Larger invisible hit area for fingers. */
.handle::after {
  content: '';
  position: absolute;
  inset: -10px;
}
.handle.nw {
  left: -7px;
  top: -7px;
  cursor: nwse-resize;
}
.handle.se {
  right: -7px;
  bottom: -7px;
  cursor: nwse-resize;
}
.handle.ne {
  right: -7px;
  top: -7px;
  cursor: nesw-resize;
}
.handle.sw {
  left: -7px;
  bottom: -7px;
  cursor: nesw-resize;
}
.bar {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 10px);
  transform: translateX(-50%);
  display: flex;
  gap: 2px;
  padding: 3px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  box-shadow: var(--shadow);
  cursor: default;
  z-index: 2;
}
.bar.below {
  bottom: auto;
  top: calc(100% + 10px);
}
.bar-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 30px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.bar-btn:hover {
  background: var(--hover);
}
.bar-btn.danger:hover {
  color: var(--danger);
}
</style>

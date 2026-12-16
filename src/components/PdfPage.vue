<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { renderPage, type PageInfo, type RenderTask } from '../pdf/render'
import { centredViewportRect, viewportRectToPdfRect } from '../pdf/coords'
import { useDocumentStore } from '../stores/document'
import { useSignaturesStore } from '../stores/signatures'
import { DEFAULT_PLACEMENT_WIDTH_PT } from '../types'
import { describeError, notify } from '../notify'
import { PAGE_OBSERVER, type PageObserver } from './pageObserver'
import PlacedSignature from './PlacedSignature.vue'

const props = defineProps<{ page: PageInfo; scale: number }>()
const doc = useDocumentStore()
const sigs = useSignaturesStore()
const observer = inject<PageObserver>(PAGE_OBSERVER)!

const root = ref<HTMLElement>()
const host = ref<HTMLElement>()
const near = ref(false)
/** Scale of the canvas currently on screen (null = none). */
const renderedScale = ref<number | null>(null)

const viewport = computed(() => props.page.proxy.getViewport({ scale: props.scale }))
const size = computed(() => ({ width: props.page.width * props.scale, height: props.page.height * props.scale }))
const placements = computed(() => doc.placements.filter((p) => p.pageIndex === props.page.index))
const armed = computed(() => doc.armedSignatureId !== null)

let task: RenderTask | null = null
let timer: ReturnType<typeof setTimeout> | undefined

async function render() {
  const el = host.value
  if (!el || !near.value) return
  task?.cancel()
  const scale = props.scale
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  const t = renderPage(props.page.proxy, canvas, scale, window.devicePixelRatio || 1)
  task = t
  try {
    await t.promise
  } catch (e) {
    if ((e as Error)?.name === 'RenderingCancelledException') return
    notify('error', `Page ${props.page.index + 1} couldn't be displayed.`)
    return
  } finally {
    if (task === t) task = null
  }
  if (!near.value) return release()
  // Swap in the finished canvas; the old one stays visible (stretched) until now.
  for (const old of el.querySelectorAll('canvas')) freeCanvas(old)
  el.replaceChildren(canvas)
  renderedScale.value = scale
}

function freeCanvas(c: HTMLCanvasElement) {
  // Shrinking first releases the backing store promptly (notably on iOS).
  c.width = 0
  c.height = 0
  c.remove()
}

function release() {
  task?.cancel()
  task = null
  clearTimeout(timer)
  if (host.value) for (const c of host.value.querySelectorAll('canvas')) freeCanvas(c)
  renderedScale.value = null
  props.page.proxy.cleanup()
}

function onVisibility(isNear: boolean) {
  near.value = isNear
  if (isNear) {
    if (renderedScale.value !== props.scale) void render()
  } else {
    release()
  }
}

// Re-render after zoom settles; meanwhile the old canvas scales via CSS.
watch(
  () => props.scale,
  () => {
    clearTimeout(timer)
    if (near.value) timer = setTimeout(render, 140)
  },
)

function onOverlayClick(e: MouseEvent) {
  const id = doc.armedSignatureId
  if (!id) {
    doc.selectedId = null
    return
  }
  const sig = sigs.list.find((s) => s.id === id)
  if (!sig) {
    doc.armedSignatureId = null
    return
  }
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const centre = { x: e.clientX - box.left, y: e.clientY - box.top }
  const vp = viewport.value
  const screen = centredViewportRect(vp, centre, DEFAULT_PLACEMENT_WIDTH_PT, sig.heightPx / sig.widthPx, props.scale)
  doc.armedSignatureId = null
  doc.place(sig, props.page.index, viewportRectToPdfRect(vp, screen)).catch((err: unknown) => {
    notify('error', describeError(err, "The signature couldn't be placed."))
  })
}

onMounted(() => root.value && observer.observe(root.value, onVisibility))
onBeforeUnmount(() => {
  if (root.value) observer.unobserve(root.value)
  release()
})
</script>

<template>
  <div
    ref="root"
    class="page"
    :style="{ width: `${size.width}px`, height: `${size.height}px` }"
    :data-page-index="page.index"
    :data-rendered="renderedScale === scale ? 'true' : 'false'"
    role="region"
    :aria-label="`Page ${page.index + 1}`"
  >
    <div ref="host" class="canvas-host"></div>
    <div v-if="renderedScale === null" class="page-loading" aria-hidden="true">{{ page.index + 1 }}</div>
    <div class="overlay" :class="{ armed }" data-testid="page-overlay" @click="onOverlayClick">
      <PlacedSignature v-for="p in placements" :key="p.id" :placement="p" :viewport="viewport" :scale="scale" />
    </div>
  </div>
</template>

<style scoped>
.page {
  position: relative;
  background: #fff;
  box-shadow: var(--page-shadow);
  flex: none;
}
.canvas-host,
.overlay {
  position: absolute;
  inset: 0;
}
.canvas-host :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
.page-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #b8bdc6;
  font-size: 1.4rem;
  font-variant-numeric: tabular-nums;
}
.overlay.armed {
  cursor: copy;
}
</style>

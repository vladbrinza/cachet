<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useDocumentStore } from '../stores/document'
import { useSignaturesStore } from '../stores/signatures'
import { createPageObserver, PAGE_OBSERVER, type PageObserver } from './pageObserver'
import PdfPage from './PdfPage.vue'

const doc = useDocumentStore()
const sigs = useSignaturesStore()

const scroller = ref<HTMLElement>()
const inner = ref<HTMLElement>()
const currentPage = ref(1)

const PAD = 24
const DEFAULT_MAX_SCALE = 1.5

// The observer needs the scroll element, which exists only after mount, but
// children inject it during setup: hand them a proxy that queues until ready.
let real: (PageObserver & { disconnect(): void }) | null = null
const pending: [Element, (near: boolean) => void][] = []
provide<PageObserver>(PAGE_OBSERVER, {
  observe(el, cb) {
    if (real) real.observe(el, cb)
    else pending.push([el, cb])
  },
  unobserve(el) {
    real?.unobserve(el)
  },
})

const armedName = computed(() => sigs.list.find((s) => s.id === doc.armedSignatureId)?.name)

// ---- zoom with a stable anchor -------------------------------------------

/** Point (relative to the scroller's box) that should stay put while zooming. */
let zoomAnchor: { x: number; y: number } | null = null

function pageEls(): HTMLElement[] {
  return inner.value ? Array.from(inner.value.querySelectorAll<HTMLElement>(':scope > .page')) : []
}

function captureAnchor() {
  const s = scroller.value
  if (!s) return null
  const a = zoomAnchor ?? { x: s.clientWidth / 2, y: s.clientHeight / 2 }
  zoomAnchor = null
  const cy = s.scrollTop + a.y
  const cx = s.scrollLeft + a.x
  const els = pageEls()
  let el = els.find((p) => p.offsetTop + p.offsetHeight >= cy) ?? els.at(-1)
  if (!el) return null
  return {
    a,
    index: Number(el.dataset.pageIndex),
    fy: (cy - el.offsetTop) / el.offsetHeight,
    fx: (cx - el.offsetLeft) / el.offsetWidth,
  }
}

watch(
  () => doc.scale,
  async () => {
    const anchor = captureAnchor()
    await nextTick()
    const s = scroller.value
    if (!anchor || !s) return
    const el = pageEls()[anchor.index]
    if (!el) return
    s.scrollTop = el.offsetTop + anchor.fy * el.offsetHeight - anchor.a.y
    s.scrollLeft = el.offsetLeft + anchor.fx * el.offsetWidth - anchor.a.x
  },
  { flush: 'pre' },
)

function fitWidth(maxScale = Infinity) {
  const s = scroller.value
  if (!s || !doc.pages.length) return
  const widest = Math.max(...doc.pages.map((p) => p.width))
  doc.setScale(Math.min(maxScale, (s.clientWidth - PAD * 2) / widest))
}

function onWheel(e: WheelEvent) {
  if (!(e.ctrlKey || e.metaKey)) return
  // Ctrl/⌘ + wheel, and trackpad pinch (reported as ctrl+wheel).
  e.preventDefault()
  const box = scroller.value!.getBoundingClientRect()
  zoomAnchor = { x: e.clientX - box.left, y: e.clientY - box.top }
  const delta = Math.max(-50, Math.min(50, e.deltaY))
  doc.setScale(doc.scale * Math.exp(-delta * 0.01))
}

// ---- current page indicator --------------------------------------------

let raf = 0
function onScroll() {
  if (raf) return
  raf = requestAnimationFrame(() => {
    raf = 0
    const s = scroller.value
    if (!s) return
    const mid = s.scrollTop + s.clientHeight / 2
    const els = pageEls()
    let lo = 0
    let hi = els.length - 1
    while (lo < hi) {
      const m = (lo + hi) >> 1
      const el = els[m]!
      if (el.offsetTop + el.offsetHeight < mid) lo = m + 1
      else hi = m
    }
    currentPage.value = lo + 1
  })
}

function scrollToPage(n: number) {
  const el = pageEls()[n - 1]
  if (el && scroller.value) scroller.value.scrollTop = el.offsetTop - PAD / 2
}

// New document: start at fit-width (capped) and at the top.
watch(
  () => doc.pdf,
  async (pdf) => {
    if (!pdf) return
    await nextTick()
    fitWidth(DEFAULT_MAX_SCALE)
    if (scroller.value) scroller.value.scrollTop = 0
    currentPage.value = 1
  },
)

onMounted(() => {
  real = createPageObserver(scroller.value!)
  for (const [el, cb] of pending.splice(0)) real.observe(el, cb)
  // Non-passive so ctrl+wheel can stop the browser's own page zoom.
  scroller.value!.addEventListener('wheel', onWheel, { passive: false })
  if (doc.pdf) fitWidth(DEFAULT_MAX_SCALE)
})

onBeforeUnmount(() => {
  real?.disconnect()
  scroller.value?.removeEventListener('wheel', onWheel)
  cancelAnimationFrame(raf)
})

defineExpose({ fitWidth: () => fitWidth(), currentPage, scrollToPage })
</script>

<template>
  <div class="viewer-wrap">
    <div v-if="armedName" class="armed-banner" role="status">
      Click or tap on a page to place “{{ armedName }}”.
      <button type="button" class="link-btn" @click="doc.armedSignatureId = null">Cancel</button>
    </div>
    <div ref="scroller" class="viewer" data-testid="viewer" :data-doc="doc.docId" @scroll.passive="onScroll">
      <div ref="inner" class="pages" :style="{ padding: `${PAD}px`, gap: `${PAD / 1.5}px` }">
        <PdfPage v-for="p in doc.pages" :key="p.index" :page="p" :scale="doc.scale" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer-wrap {
  position: relative;
  height: 100%;
}
.viewer {
  position: relative;
  height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  background: var(--canvas-bg);
}
.pages {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: max-content;
  min-width: 100%;
  box-sizing: border-box;
}
.armed-banner {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 5;
  width: max-content;
  max-width: calc(100% - 24px);
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
  font-size: 0.85rem;
  box-shadow: var(--shadow);
}
.link-btn {
  margin-left: 8px;
  border: none;
  background: none;
  color: inherit;
  text-decoration: underline;
  font: inherit;
  cursor: pointer;
  padding: 0;
}
</style>

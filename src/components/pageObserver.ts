import type { InjectionKey } from 'vue'

export type PageObserver = {
  observe(el: Element, cb: (near: boolean) => void): void
  unobserve(el: Element): void
}

export const PAGE_OBSERVER: InjectionKey<PageObserver> = Symbol('page-observer')

/**
 * One IntersectionObserver for all pages. A page counts as "near" when it is
 * within one screen-height of the visible area; only near pages keep a canvas.
 */
export function createPageObserver(root: Element): PageObserver & { disconnect(): void } {
  const callbacks = new WeakMap<Element, (near: boolean) => void>()
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting)
    },
    { root, rootMargin: '100% 0px 100% 0px' },
  )
  return {
    observe(el, cb) {
      callbacks.set(el, cb)
      io.observe(el)
    },
    unobserve(el) {
      callbacks.delete(el)
      io.unobserve(el)
    },
    disconnect: () => io.disconnect(),
  }
}

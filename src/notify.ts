import { reactive } from 'vue'

export type NoticeAction = { label: string; run: () => void }
export type Notice = { id: number; kind: 'error' | 'info' | 'success'; text: string; action?: NoticeAction }

let nextId = 1
export const notices = reactive<Notice[]>([])

export function notify(
  kind: Notice['kind'],
  text: string,
  timeoutMs = kind === 'error' ? 0 : 4000,
  action?: NoticeAction,
) {
  const id = nextId++
  notices.push({ id, kind, text, action })
  if (timeoutMs > 0) setTimeout(() => dismiss(id), timeoutMs)
  return id
}

export function dismiss(id: number) {
  const i = notices.findIndex((n) => n.id === id)
  if (i >= 0) notices.splice(i, 1)
}

/** Turn anything thrown into a sentence a user can act on. */
export function describeError(e: unknown, fallback: string): string {
  if (e instanceof Error && e.name === 'UserFacingError') return e.message
  if (e instanceof Error && e.message && !/^[A-Z][a-zA-Z]+Error\b/.test(e.message)) {
    return `${fallback} (${e.message})`
  }
  return fallback
}

export type ConfirmRequest = {
  title: string
  body: string
  confirmLabel: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

export const confirmState = reactive<{ current: ConfirmRequest | null }>({ current: null })

export function confirmDialog(opts: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  confirmState.current?.resolve(false)
  return new Promise((resolve) => {
    confirmState.current = {
      ...opts,
      resolve: (ok) => {
        confirmState.current = null
        resolve(ok)
      },
    }
  })
}

import type { Rect } from './pdf/coords'

export type InkColor = 'black' | 'blue'

export const INK: Record<InkColor, string> = {
  black: '#111111',
  blue: '#1a2f7a',
}

export type SavedSignature = {
  id: string
  name: string
  /** Trimmed, transparent PNG rendered at 3x its displayed size. */
  png: Blob
  widthPx: number
  heightPx: number
  createdAt: number
  order: number
}

/**
 * A signature placed on a page. The rect is in the PDF user space of that
 * page (points, bottom-left origin), never in screen pixels. The image is
 * always drawn upright as seen on screen.
 */
export type Placement = Rect & {
  id: string
  signatureId: string
  /** 0-based */
  pageIndex: number
}

export const MAX_SIGNATURES = 5
/** Default visual width of a newly placed signature, in PDF points. */
export const DEFAULT_PLACEMENT_WIDTH_PT = 150

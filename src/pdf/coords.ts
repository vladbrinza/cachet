/**
 * Pure coordinate helpers. No DOM, no pdf.js import: they take any object
 * that behaves like a pdf.js PageViewport, so they are unit-testable with a
 * real viewport in Node.
 *
 * Conventions
 * - "PDF rect": axis-aligned box in the page's PDF user space (points,
 *   origin bottom-left, absolute coordinates, so a CropBox with a non-zero
 *   origin is already accounted for). This is what Placement stores.
 * - "Viewport rect": axis-aligned box in viewport pixels (origin top-left)
 *   for the viewport's scale and the page's /Rotate.
 * - The signature image is always drawn upright as seen on screen. On a page
 *   with /Rotate 90 or 270 the image's visual width therefore runs along the
 *   PDF rect's height.
 */

export type Rect = { x: number; y: number; width: number; height: number }
export type Point = { x: number; y: number }
export type Rotation = 0 | 90 | 180 | 270

/** The subset of pdf.js PageViewport that we rely on. */
export interface ViewportLike {
  readonly width: number
  readonly height: number
  convertToViewportPoint(x: number, y: number): number[]
  convertToPdfPoint(x: number, y: number): number[]
}

/** Normalise any /Rotate value (negative, >= 360) to 0/90/180/270. */
export function normalizeRotation(deg: number): Rotation {
  const r = ((Math.round(deg / 90) * 90) % 360 + 360) % 360
  return r as Rotation
}

function bbox(points: number[][]): Rect {
  const xs = points.map((p) => p[0] ?? 0)
  const ys = points.map((p) => p[1] ?? 0)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY }
}

function corners(r: Rect): [number, number][] {
  return [
    [r.x, r.y],
    [r.x + r.width, r.y],
    [r.x, r.y + r.height],
    [r.x + r.width, r.y + r.height],
  ]
}

export function viewportToPdfPoint(vp: ViewportLike, p: Point): Point {
  const [x = 0, y = 0] = vp.convertToPdfPoint(p.x, p.y)
  return { x, y }
}

export function pdfToViewportPoint(vp: ViewportLike, p: Point): Point {
  const [x = 0, y = 0] = vp.convertToViewportPoint(p.x, p.y)
  return { x, y }
}

/** PDF user-space rect -> viewport (screen) rect. */
export function pdfRectToViewportRect(vp: ViewportLike, r: Rect): Rect {
  return bbox(corners(r).map(([x, y]) => vp.convertToViewportPoint(x, y)))
}

/** Viewport (screen) rect -> PDF user-space rect. */
export function viewportRectToPdfRect(vp: ViewportLike, r: Rect): Rect {
  return bbox(corners(r).map(([x, y]) => vp.convertToPdfPoint(x, y)))
}

/** Size of the PDF rect as the user sees it (upright), in points. */
export function visualSize(r: Rect, rotation: Rotation): { width: number; height: number } {
  return rotation === 90 || rotation === 270
    ? { width: r.height, height: r.width }
    : { width: r.width, height: r.height }
}

/**
 * Viewport rect of a signature of the given visual size (in PDF points),
 * centred on a viewport point and clamped inside the page.
 */
export function centredViewportRect(
  vp: ViewportLike,
  centre: Point,
  visualWidthPt: number,
  aspect: number, // height / width of the signature image
  scale: number,
): Rect {
  let width = visualWidthPt * scale
  let height = width * aspect
  // Never larger than the page.
  const fit = Math.min(1, vp.width / width, vp.height / height)
  width *= fit
  height *= fit
  return clampRect({ x: centre.x - width / 2, y: centre.y - height / 2, width, height }, vp)
}

/** Keep a viewport rect fully inside the page (moves it, never resizes). */
export function clampRect(r: Rect, bounds: { width: number; height: number }): Rect {
  const x = Math.min(Math.max(r.x, 0), Math.max(0, bounds.width - r.width))
  const y = Math.min(Math.max(r.y, 0), Math.max(0, bounds.height - r.height))
  return { ...r, x, y }
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se'

/**
 * Aspect-locked resize of a viewport rect by dragging one corner.
 * The opposite corner stays fixed. dx/dy are the pointer delta since drag start.
 */
export function resizeFromCorner(
  start: Rect,
  corner: Corner,
  dx: number,
  dy: number,
  minWidth: number,
  bounds: { width: number; height: number },
): Rect {
  const aspect = start.height / start.width
  const signX = corner === 'ne' || corner === 'se' ? 1 : -1
  const signY = corner === 'sw' || corner === 'se' ? 1 : -1
  // Project the pointer delta onto the diagonal so the motion feels natural.
  const wFromX = start.width + signX * dx
  const wFromY = (start.height + signY * dy) / aspect
  let width = Math.max(minWidth, (wFromX + wFromY) / 2)

  // Anchor = opposite corner.
  const ax = signX > 0 ? start.x : start.x + start.width
  const ay = signY > 0 ? start.y : start.y + start.height
  // Limit growth so the rect stays inside the page.
  const maxW = signX > 0 ? bounds.width - ax : ax
  const maxH = signY > 0 ? bounds.height - ay : ay
  width = Math.min(width, maxW, maxH / aspect)
  const height = width * aspect
  return {
    x: signX > 0 ? ax : ax - width,
    y: signY > 0 ? ay : ay - height,
    width,
    height,
  }
}

/**
 * pdf-lib drawImage parameters that make an image fill PDF rect `r` and look
 * upright to a viewer, on a page with the given /Rotate.
 *
 * pdf-lib draws the image's bottom-left corner at (x, y), then rotates the
 * image counter-clockwise about that point by `rotate` degrees. A viewer
 * shows the page rotated clockwise by /Rotate, so we pre-rotate the image
 * counter-clockwise by the same amount and move the anchor to the corner of
 * `r` where the image's bottom-left lands.
 */
export function exportDrawParams(
  r: Rect,
  rotation: Rotation,
): { x: number; y: number; width: number; height: number; rotate: Rotation } {
  const { width, height } = visualSize(r, rotation)
  switch (rotation) {
    case 0:
      return { x: r.x, y: r.y, width, height, rotate: 0 }
    case 90:
      return { x: r.x + r.width, y: r.y, width, height, rotate: 90 }
    case 180:
      return { x: r.x + r.width, y: r.y + r.height, width, height, rotate: 180 }
    case 270:
      return { x: r.x, y: r.y + r.height, width, height, rotate: 270 }
  }
}

/** Stroke geometry and drawing for the signature pad. Pure apart from the
 *  canvas context it draws into. */

export type InkPoint = { x: number; y: number; p: number }
export type Stroke = InkPoint[]

export const BASE_LINE_WIDTH = 3.4

function widthAt(p: number): number {
  return BASE_LINE_WIDTH * (0.55 + 0.9 * p)
}

const mid = (a: InkPoint, b: InkPoint): InkPoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, p: (a.p + b.p) / 2 })

/**
 * Draw stroke segments [from, to) with quadratic curves between midpoints,
 * so the line passes smoothly through the sampled points. Each segment is
 * its own path so pen pressure can vary the width along the stroke.
 */
export function drawStroke(ctx: CanvasRenderingContext2D, s: Stroke, from = 1, finished = true) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (s.length === 1 && finished) {
    const p = s[0]!
    ctx.beginPath()
    ctx.arc(p.x, p.y, widthAt(p.p) / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  for (let i = Math.max(1, from); i < s.length; i++) {
    const prev = s[i - 1]!
    const cur = s[i]!
    const start = i === 1 ? prev : mid(s[i - 2]!, prev)
    // While drawing live the tail ends at a midpoint; it is completed when
    // the stroke finishes and the canvas is redrawn.
    const end = finished && i === s.length - 1 ? cur : mid(prev, cur)
    ctx.beginPath()
    ctx.lineWidth = widthAt((start.p + end.p) / 2)
    ctx.moveTo(start.x, start.y)
    if (i === 1) ctx.lineTo(end.x, end.y)
    else ctx.quadraticCurveTo(prev.x, prev.y, end.x, end.y)
    ctx.stroke()
  }
}

export function drawAll(ctx: CanvasRenderingContext2D, strokes: Stroke[], color: string) {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  for (const s of strokes) drawStroke(ctx, s)
}

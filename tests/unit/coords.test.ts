import { describe, expect, it, beforeAll } from 'vitest'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import {
  clampRect,
  exportDrawParams,
  normalizeRotation,
  pdfRectToViewportRect,
  resizeFromCorner,
  viewportRectToPdfRect,
  visualSize,
  type Rect,
  type Rotation,
  type ViewportLike,
} from '../../src/pdf/coords'

type Case = { name: string; rotation: Rotation; crop?: [number, number, number, number] }

const CASES: Case[] = []
for (const rotation of [0, 90, 180, 270] as const) {
  CASES.push({ name: `rot ${rotation}`, rotation })
  CASES.push({ name: `rot ${rotation} + offset CropBox`, rotation, crop: [37, 53, 400, 500] })
}

const MEDIA: [number, number] = [595, 842] // A4

/** Real pdf.js viewports for every case, built from a real PDF. */
const viewports = new Map<string, ViewportLike>()

beforeAll(async () => {
  const doc = await PDFDocument.create()
  for (const c of CASES) {
    const page = doc.addPage(MEDIA)
    page.setRotation(degrees(c.rotation))
    if (c.crop) page.setCropBox(...c.crop)
  }
  const bytes = await doc.save()
  const task = getDocument({ data: bytes.slice() })
  const pdf = await task.promise
  for (let i = 0; i < CASES.length; i++) {
    const page = await pdf.getPage(i + 1)
    viewports.set(CASES[i]!.name, page.getViewport({ scale: 1.5 }))
  }
  await task.destroy()
})

function close(a: Rect, b: Rect, eps = 1e-6) {
  expect(a.x).toBeCloseTo(b.x, 6)
  expect(a.y).toBeCloseTo(b.y, 6)
  expect(a.width).toBeCloseTo(b.width, 6)
  expect(a.height).toBeCloseTo(b.height, 6)
  void eps
}

/** Apply pdf-lib's drawImage transform: translate(x,y) · rotate(ccw) · scale(w,h). */
function imageCornerToUser(
  p: ReturnType<typeof exportDrawParams>,
  u: number,
  v: number,
): [number, number] {
  const t = (p.rotate * Math.PI) / 180
  const lx = u * p.width
  const ly = v * p.height
  return [p.x + lx * Math.cos(t) - ly * Math.sin(t), p.y + lx * Math.sin(t) + ly * Math.cos(t)]
}

describe('normalizeRotation', () => {
  it.each([
    [0, 0], [90, 90], [180, 180], [270, 270], [360, 0], [450, 90], [-90, 270], [-180, 180], [720, 0],
  ])('%i -> %i', (input, expected) => {
    expect(normalizeRotation(input)).toBe(expected)
  })
})

describe.each(CASES)('coords: $name', (c) => {
  const pdfRect: Rect = { x: 120, y: 200, width: 150, height: 60 }

  it('round-trips PDF rect -> viewport -> PDF rect', () => {
    const vp = viewports.get(c.name)!
    const screen = pdfRectToViewportRect(vp, pdfRect)
    close(viewportRectToPdfRect(vp, screen), pdfRect)
  })

  it('maps the viewport origin to the right corner of the crop box', () => {
    const vp = viewports.get(c.name)!
    const [x0, y0, w, h] = c.crop ?? [0, 0, MEDIA[0], MEDIA[1]]
    // Corner of the crop box shown at the top-left of the screen, per rotation.
    const expected: Record<Rotation, [number, number]> = {
      0: [x0, y0 + h],
      90: [x0, y0],
      180: [x0 + w, y0],
      270: [x0 + w, y0 + h],
    }
    const [px, py] = vp.convertToPdfPoint(0, 0)
    expect(px).toBeCloseTo(expected[c.rotation][0], 6)
    expect(py).toBeCloseTo(expected[c.rotation][1], 6)
  })

  it('swaps visual width/height on quarter turns', () => {
    const vp = viewports.get(c.name)!
    const screen = pdfRectToViewportRect(vp, pdfRect)
    const vis = visualSize(pdfRect, c.rotation)
    expect(screen.width).toBeCloseTo(vis.width * 1.5, 6)
    expect(screen.height).toBeCloseTo(vis.height * 1.5, 6)
  })

  it('export params fill the rect exactly and draw the image upright', () => {
    const vp = viewports.get(c.name)!
    const p = exportDrawParams(pdfRect, c.rotation)
    expect(p.rotate).toBe(c.rotation)

    // The rotated image covers exactly the PDF rect.
    const cornersUser = [
      imageCornerToUser(p, 0, 0),
      imageCornerToUser(p, 1, 0),
      imageCornerToUser(p, 0, 1),
      imageCornerToUser(p, 1, 1),
    ]
    const xs = cornersUser.map((q) => q[0])
    const ys = cornersUser.map((q) => q[1])
    close(
      {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      },
      pdfRect,
    )

    // Upright on screen: image top-left (u=0,v=1) -> screen top-left of the
    // rect, image bottom-right (u=1,v=0) -> screen bottom-right.
    const screen = pdfRectToViewportRect(vp, pdfRect)
    const [tlx, tly] = vp.convertToViewportPoint(...imageCornerToUser(p, 0, 1))
    const [brx, bry] = vp.convertToViewportPoint(...imageCornerToUser(p, 1, 0))
    expect(tlx).toBeCloseTo(screen.x, 6)
    expect(tly).toBeCloseTo(screen.y, 6)
    expect(brx).toBeCloseTo(screen.x + screen.width, 6)
    expect(bry).toBeCloseTo(screen.y + screen.height, 6)
  })
})

describe('clampRect', () => {
  it('moves a rect back inside the page', () => {
    expect(clampRect({ x: -10, y: 950, width: 100, height: 50 }, { width: 600, height: 800 })).toEqual({
      x: 0, y: 750, width: 100, height: 50,
    })
  })
})

describe('resizeFromCorner', () => {
  const start: Rect = { x: 100, y: 100, width: 200, height: 100 }
  const bounds = { width: 1000, height: 1000 }

  it('keeps the aspect ratio and anchors the opposite corner (se)', () => {
    const r = resizeFromCorner(start, 'se', 100, 50, 10, bounds)
    expect(r.width / r.height).toBeCloseTo(2, 6)
    expect(r.x).toBe(100)
    expect(r.y).toBe(100)
    expect(r.width).toBeCloseTo(300, 6)
  })

  it('anchors the bottom-right when dragging nw', () => {
    const r = resizeFromCorner(start, 'nw', -100, -50, 10, bounds)
    expect(r.x + r.width).toBeCloseTo(300, 6)
    expect(r.y + r.height).toBeCloseTo(200, 6)
    expect(r.width).toBeCloseTo(300, 6)
  })

  it('respects the minimum width and the page bounds', () => {
    expect(resizeFromCorner(start, 'se', -1000, -1000, 20, bounds).width).toBe(20)
    const big = resizeFromCorner(start, 'se', 5000, 5000, 20, bounds)
    expect(big.x + big.width).toBeLessThanOrEqual(1000)
    expect(big.y + big.height).toBeLessThanOrEqual(1000)
  })
})

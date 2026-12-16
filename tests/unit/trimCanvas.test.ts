import { describe, expect, it } from 'vitest'
import { opaqueBounds, padBounds } from '../../src/utils/trimCanvas'

function image(w: number, h: number, opaque: [number, number][]) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (const [x, y] of opaque) d[(y * w + x) * 4 + 3] = 255
  return d
}

describe('opaqueBounds', () => {
  it('returns null for a fully transparent image', () => {
    expect(opaqueBounds(image(4, 4, []), 4, 4)).toBeNull()
  })
  it('finds the tight box around opaque pixels', () => {
    expect(opaqueBounds(image(10, 8, [[2, 3], [7, 5], [4, 1]]), 10, 8)).toEqual({ x: 2, y: 1, width: 6, height: 5 })
  })
  it('handles a single corner pixel', () => {
    expect(opaqueBounds(image(5, 5, [[4, 4]]), 5, 5)).toEqual({ x: 4, y: 4, width: 1, height: 1 })
  })
})

describe('padBounds', () => {
  it('pads and clips to the image', () => {
    expect(padBounds({ x: 1, y: 1, width: 3, height: 3 }, 2, 5, 5)).toEqual({ x: 0, y: 0, width: 5, height: 5 })
    expect(padBounds({ x: 3, y: 3, width: 2, height: 2 }, 1, 10, 10)).toEqual({ x: 2, y: 2, width: 4, height: 4 })
  })
})

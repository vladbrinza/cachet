export type Bounds = { x: number; y: number; width: number; height: number }

/**
 * Smallest box containing every pixel with alpha > threshold, or null if the
 * image is fully transparent. Pure: works on raw RGBA data.
 */
export function opaqueBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 0,
): Bounds | null {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    for (let x = 0; x < width; x++) {
      if (data[row + x * 4 + 3]! > threshold) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

/** Grow bounds by `pad` pixels on every side, clipped to the image. */
export function padBounds(b: Bounds, pad: number, width: number, height: number): Bounds {
  const x = Math.max(0, b.x - pad)
  const y = Math.max(0, b.y - pad)
  return {
    x,
    y,
    width: Math.min(width, b.x + b.width + pad) - x,
    height: Math.min(height, b.y + b.height + pad) - y,
  }
}

/** Crop the transparent margins of a canvas. Returns null if it is empty. */
export function trimCanvas(canvas: HTMLCanvasElement, pad = 0): HTMLCanvasElement | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const found = opaqueBounds(data, canvas.width, canvas.height)
  if (!found) return null
  const b = padBounds(found, pad, canvas.width, canvas.height)
  const out = document.createElement('canvas')
  out.width = b.width
  out.height = b.height
  out.getContext('2d')!.drawImage(canvas, b.x, b.y, b.width, b.height, 0, 0, b.width, b.height)
  return out
}

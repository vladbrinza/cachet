import { PDFDocument, degrees, type PDFImage } from 'pdf-lib'
import type { Placement } from '../types'
import { exportDrawParams, normalizeRotation } from './coords'

export type SignatureImage = { id: string; png: Uint8Array }

/**
 * Write a new PDF with every placement drawn (flattened) into page content.
 * Each distinct signature image is embedded once, however often it is placed.
 * `original` is never modified.
 */
export async function exportSignedPdf(
  original: Uint8Array,
  placements: readonly Placement[],
  images: readonly SignatureImage[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original.slice(), { updateMetadata: false })
  const pngById = new Map(images.map((i) => [i.id, i.png]))
  const embedded = new Map<string, PDFImage>()
  const pageCount = doc.getPageCount()

  for (const p of placements) {
    if (p.pageIndex < 0 || p.pageIndex >= pageCount) {
      throw new Error(`Placement refers to page ${p.pageIndex + 1}, but the document has ${pageCount} pages.`)
    }
    let image = embedded.get(p.signatureId)
    if (!image) {
      const png = pngById.get(p.signatureId)
      if (!png) throw new Error('A placed signature was deleted from the library. Remove it from the page and try again.')
      image = await doc.embedPng(png)
      embedded.set(p.signatureId, image)
    }
    const page = doc.getPage(p.pageIndex)
    const rotation = normalizeRotation(page.getRotation().angle)
    const d = exportDrawParams(p, rotation)
    page.drawImage(image, { x: d.x, y: d.y, width: d.width, height: d.height, rotate: degrees(d.rotate) })
  }

  return doc.save()
}

/** Default output name: "<original>-signed.pdf". */
export function signedFileName(original: string): string {
  const base = original.replace(/\.pdf$/i, '') || 'document'
  return `${base}-signed.pdf`
}

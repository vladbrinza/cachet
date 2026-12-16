import { describe, expect, it } from 'vitest'
import { deflateSync } from 'node:zlib'
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from 'pdf-lib'
import { exportSignedPdf, signedFileName } from '../../src/pdf/export'
import { inspectPdf } from '../../src/pdf/inspect'
import { makeFixture } from '../../scripts/fixtures-lib'
import type { Placement } from '../../src/types'

/** Minimal RGBA PNG encoder for tests. */
function png(w: number, h: number, rgba: [number, number, number, number]): Uint8Array {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    return c >>> 0
  })
  const crc = (buf: Uint8Array) => {
    let c = 0xffffffff
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, data.length)
    out.set(new TextEncoder().encode(type), 4)
    out.set(data, 8)
    dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)))
    return out
  }
  const ihdr = new Uint8Array(13)
  const dv = new DataView(ihdr.buffer)
  dv.setUint32(0, w)
  dv.setUint32(4, h)
  ihdr.set([8, 6, 0, 0, 0], 8)
  const raw = new Uint8Array(h * (1 + w * 4))
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(rgba, y * (1 + w * 4) + 1 + x * 4)
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]
  const total = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) (total.set(p, o), (o += p.length))
  return total
}

const sigA = { id: 'a', png: png(30, 10, [0, 0, 0, 255]) }
const sigB = { id: 'b', png: png(20, 10, [20, 40, 120, 255]) }

function placement(p: Partial<Placement>): Placement {
  return { id: crypto.randomUUID(), signatureId: 'a', pageIndex: 0, x: 100, y: 100, width: 150, height: 50, ...p }
}

function countImageXObjects(doc: PDFDocument): number {
  let n = 0
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (
      obj instanceof PDFRawStream &&
      obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image') &&
      obj.dict.get(PDFName.of('ColorSpace')) === PDFName.of('DeviceRGB')
    )
      n++
  }
  return n
}

describe('exportSignedPdf', () => {
  it('embeds each distinct signature once, however often it is placed', async () => {
    const original = await makeFixture('a4-portrait')
    const out = await exportSignedPdf(
      original,
      [placement({}), placement({ y: 300 }), placement({ pageIndex: 1 }), placement({ signatureId: 'b' })],
      [sigA, sigB],
    )
    const doc = await PDFDocument.load(out)
    // Count colour images only (alpha masks are separate grey images).
    expect(countImageXObjects(doc)).toBe(2)
    // Distinct image objects referenced from each page.
    const xobjs = (i: number) => {
      const dict = doc.getPage(i).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict)
      return new Set(dict.values().map(String)).size
    }
    expect(xobjs(0)).toBe(2)
    expect(xobjs(1)).toBe(1)
  })

  it('never mutates the original bytes', async () => {
    const original = await makeFixture('rotate-90')
    const copy = original.slice()
    await exportSignedPdf(original, [placement({})], [sigA])
    expect(original).toEqual(copy)
  })

  it('reports a clear error for an out-of-range page or a missing signature', async () => {
    const original = await makeFixture('rotate-0')
    await expect(exportSignedPdf(original, [placement({ pageIndex: 5 })], [sigA])).rejects.toThrow(/page 6/)
    await expect(exportSignedPdf(original, [placement({ signatureId: 'zzz' })], [sigA])).rejects.toThrow(/deleted/)
  })
})

describe('inspectPdf', () => {
  it('accepts a normal PDF', async () => {
    expect(await inspectPdf(await makeFixture('a4-portrait'))).toEqual({ ok: true, hasDigitalSignatures: false })
  })
  it('detects encryption', async () => {
    const r = await inspectPdf(await makeFixture('encrypted'))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toBe('encrypted')
  })
  it('detects existing digital signatures', async () => {
    expect(await inspectPdf(await makeFixture('signed'))).toEqual({ ok: true, hasDigitalSignatures: true })
  })
  it('rejects garbage', async () => {
    const r = await inspectPdf(new TextEncoder().encode('not a pdf'))
    expect(r.ok).toBe(false)
  })
})

describe('signedFileName', () => {
  it.each([
    ['contract.pdf', 'contract-signed.pdf'],
    ['Contract.PDF', 'Contract-signed.pdf'],
    ['noext', 'noext-signed.pdf'],
    ['.pdf', 'document-signed.pdf'],
  ])('%s -> %s', (a, b) => expect(signedFileName(a)).toBe(b))
})

import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, EncryptedPDFError } from 'pdf-lib'

export type PdfInspection =
  | { ok: true; hasDigitalSignatures: boolean }
  | { ok: false; reason: 'encrypted' | 'invalid'; message: string }

export const PROTECTED_MESSAGE = "This PDF is protected and can't be signed here."

/**
 * Check, with the same library that will write the file, that we can sign it,
 * and whether it already carries digital signatures that editing would break.
 */
export async function inspectPdf(bytes: Uint8Array): Promise<PdfInspection> {
  let doc: PDFDocument
  try {
    doc = await PDFDocument.load(bytes.slice(), { updateMetadata: false })
  } catch (e) {
    // pdf-lib's ES5 build breaks `instanceof` on its error subclasses, so also check the message.
    if (e instanceof EncryptedPDFError || /encrypted/i.test(String((e as Error)?.message)))
      return { ok: false, reason: 'encrypted', message: PROTECTED_MESSAGE }
    return { ok: false, reason: 'invalid', message: "This file couldn't be read as a PDF. It may be damaged." }
  }
  return { ok: true, hasDigitalSignatures: hasDigitalSignatures(doc) }
}

function hasDigitalSignatures(doc: PDFDocument): boolean {
  const acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
  if (!acro) return false
  const flags = acro.lookupMaybe(PDFName.of('SigFlags'), PDFNumber)
  if (flags && (flags.asNumber() & 1) === 1) return true
  // Walk the field tree looking for /FT /Sig with a value.
  const fields = acro.lookupMaybe(PDFName.of('Fields'), PDFArray)
  const seen = new Set<PDFDict>()
  const stack: PDFDict[] = []
  const push = (arr: PDFArray | undefined) => {
    if (!arr) return
    for (let i = 0; i < arr.size(); i++) {
      const d = arr.lookupMaybe(i, PDFDict)
      if (d && !seen.has(d)) {
        seen.add(d)
        stack.push(d)
      }
    }
  }
  push(fields)
  while (stack.length) {
    const f = stack.pop()!
    const ft = f.lookupMaybe(PDFName.of('FT'), PDFName)
    if (ft === PDFName.of('Sig') && f.has(PDFName.of('V'))) return true
    push(f.lookupMaybe(PDFName.of('Kids'), PDFArray))
  }
  return false
}

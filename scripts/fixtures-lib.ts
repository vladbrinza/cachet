import {
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib'
import { PDFDocument as CantooDocument } from '@cantoo/pdf-lib'

export const A4: [number, number] = [595.28, 841.89]
export const LETTER: [number, number] = [612, 792]

export type FixtureName =
  | 'a4-portrait'
  | 'letter-landscape'
  | 'rotate-0'
  | 'rotate-90'
  | 'rotate-180'
  | 'rotate-270'
  | 'offset-cropbox'
  | 'offset-cropbox-rotate-90'
  | 'mixed-sizes'
  | 'pages-300'
  | 'encrypted'
  | 'signed'

/** Fixtures the e2e "place and save" test runs against (one page each). */
export const ROTATION_FIXTURES: FixtureName[] = [
  'rotate-0',
  'rotate-90',
  'rotate-180',
  'rotate-270',
  'offset-cropbox',
  'offset-cropbox-rotate-90',
]

/** Light page decoration: a border, a label and an arrow pointing "up". */
function decorate(page: PDFPage, font: PDFFont, label: string) {
  const { x, y, width, height } = page.getCropBox()
  page.drawRectangle({
    x: x + 10,
    y: y + 10,
    width: width - 20,
    height: height - 20,
    borderColor: rgb(0.6, 0.6, 0.6),
    borderWidth: 1,
  })
  page.drawText(label, { x: x + 30, y: y + height - 50, size: 18, font, color: rgb(0.3, 0.3, 0.3) })
  page.drawText('This text is written along the page\'s own x-axis.', {
    x: x + 30,
    y: y + height - 75,
    size: 10,
    font,
    color: rgb(0.45, 0.45, 0.45),
  })
}

async function base(): Promise<[PDFDocument, PDFFont]> {
  const doc = await PDFDocument.create()
  doc.setTitle('PDF Sign test fixture')
  doc.setProducer('pdf-sign fixtures')
  doc.setCreationDate(new Date(Date.UTC(2026, 0, 1)))
  doc.setModificationDate(new Date(Date.UTC(2026, 0, 1)))
  return [doc, await doc.embedFont(StandardFonts.Helvetica)]
}

export async function makeFixture(name: FixtureName): Promise<Uint8Array> {
  const [doc, font] = await base()

  switch (name) {
    case 'a4-portrait': {
      decorate(doc.addPage(A4), font, 'A4 portrait')
      decorate(doc.addPage(A4), font, 'A4 portrait, page 2')
      break
    }
    case 'letter-landscape': {
      decorate(doc.addPage([LETTER[1], LETTER[0]]), font, 'Letter landscape')
      break
    }
    case 'rotate-0':
    case 'rotate-90':
    case 'rotate-180':
    case 'rotate-270': {
      const r = Number(name.split('-')[1])
      const page = doc.addPage(A4)
      decorate(page, font, `/Rotate ${r}`)
      page.setRotation(degrees(r))
      break
    }
    case 'offset-cropbox':
    case 'offset-cropbox-rotate-90': {
      const page = doc.addPage([700, 900])
      page.setCropBox(80, 120, 500, 650)
      decorate(page, font, 'Offset CropBox (80,120 500x650)')
      if (name.endsWith('90')) page.setRotation(degrees(90))
      break
    }
    case 'mixed-sizes': {
      decorate(doc.addPage(A4), font, 'A4')
      decorate(doc.addPage([LETTER[1], LETTER[0]]), font, 'Letter landscape')
      const r = doc.addPage([300, 400])
      decorate(r, font, 'Small, /Rotate 90')
      r.setRotation(degrees(90))
      decorate(doc.addPage([1190.55, 841.89]), font, 'A3 landscape')
      const c = doc.addPage([600, 800])
      c.setCropBox(50, 50, 400, 500)
      decorate(c, font, 'Cropped, /Rotate 270')
      c.setRotation(degrees(270))
      break
    }
    case 'pages-300': {
      for (let i = 1; i <= 300; i++) decorate(doc.addPage(A4), font, `Page ${i} of 300`)
      break
    }
    case 'encrypted': {
      decorate(doc.addPage(A4), font, 'Encrypted')
      const plain = await doc.save()
      const enc = await CantooDocument.load(plain)
      enc.encrypt({ userPassword: 'secret', ownerPassword: 'owner-secret' })
      return enc.save()
    }
    case 'signed': {
      // Structurally signed (AcroForm /SigFlags 3 + a /Sig field with a
      // value). The signature bytes are dummies: enough to trigger the
      // "existing digital signatures" warning, not to validate.
      const page = doc.addPage(A4)
      decorate(page, font, 'Already digitally signed')
      const ctx = doc.context
      const sigValue = ctx.obj({
        Type: 'Sig',
        Filter: 'Adobe.PPKLite',
        SubFilter: 'adbe.pkcs7.detached',
        ByteRange: [0, 0, 0, 0],
        Contents: PDFString.of('0000'),
        M: PDFString.of('D:20260101000000Z'),
      })
      const widget = ctx.obj({
        Type: 'Annot',
        Subtype: 'Widget',
        FT: 'Sig',
        T: PDFString.of('Signature1'),
        Rect: [0, 0, 0, 0],
        F: 132,
        P: page.ref,
        V: ctx.register(sigValue),
      })
      const widgetRef = ctx.register(widget)
      page.node.set(PDFName.of('Annots'), ctx.obj([widgetRef]))
      doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [widgetRef], SigFlags: 3 }))
      break
    }
  }
  return doc.save()
}

export const ALL_FIXTURES: FixtureName[] = [
  'a4-portrait',
  'letter-landscape',
  'rotate-0',
  'rotate-90',
  'rotate-180',
  'rotate-270',
  'offset-cropbox',
  'offset-cropbox-rotate-90',
  'mixed-sizes',
  'pages-300',
  'encrypted',
  'signed',
]

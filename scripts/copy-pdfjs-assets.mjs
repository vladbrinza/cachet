// Copies the pdf.js runtime data (CMaps, standard fonts, wasm decoders, ICC
// profiles) into public/pdfjs so they are served locally and precached for
// offline use. Nothing is ever fetched from a CDN.
import { cp, rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'pdfjs-dist')
const dest = join(root, 'public', 'pdfjs')
await rm(dest, { recursive: true, force: true })
await mkdir(dest, { recursive: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  await cp(join(src, dir), join(dest, dir), {
    recursive: true,
    // QuickJS only powers in-PDF JavaScript, which we never run.
    filter: (p) => !/quickjs/i.test(p),
  })
}

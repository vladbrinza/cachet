# Cachet

Sign PDFs without handing them to anyone.

Cachet is a small app that does one thing: open a PDF, put a hand-drawn signature anywhere on any page, and save a signed copy. Everything happens on your device. Nothing is uploaded, and there are no accounts and no tracking. It runs in the browser, installs as an app, and works offline after the first visit.

Built with Vue 3, pdf.js (rendering) and pdf-lib (writing).

## Features

- Draw and keep up to 5 signatures (black or dark-blue ink). They're stored in the browser's IndexedDB, and the app asks the browser to keep that storage rather than clear it when space runs low. If the browser says no, the signature list shows a warning.
- Open a PDF with the file picker or by dropping it on the window.
- Pick a signature, then click or tap on a page to place it. Drag to move, pull a corner to resize (the aspect ratio is kept), and duplicate or delete it. Undo/redo with Ctrl/⌘ Z and Ctrl/⌘ ⇧ Z.
- Keyboard: Tab to a placed signature, arrows move it 1 pt (Shift: 10 pt), Delete removes it, Ctrl/⌘ D duplicates it.
- Save writes `<name>-signed.pdf`. The original file is never changed.

## Run, test, build

Requires Node 20 or later.

```bash
npm install
```

```bash
npm run dev
```

Opens the app at http://localhost:5173.

```bash
npm test
```

Runs the unit tests (Vitest): coordinate conversion, export anchors for /Rotate 0/90/180/270 and offset CropBoxes, the export itself, PDF inspection, canvas trimming, and the third-party license collector.

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

Runs the end-to-end tests (Playwright) against the production build. They sign every geometry fixture and check the output pixel by pixel. They also cover the 300-page document, encrypted and already-signed PDFs, editing, the signature library, the full flow with the network switched off, and the rule that no request leaves the app's origin.

```bash
npm run fixtures
```

Writes the test PDFs to `tests/fixtures/` (the e2e tests also generate them on demand).

```bash
npm run build
```

Builds the static web app into `dist/`, including the service worker, the manifest and `third-party-licenses.txt` (the licenses of every bundled package, linked from the app as "Open-source licenses"). Serve that folder over HTTPS from any static host. After the first visit it works fully offline. Chrome and Edge can install it as an app ("Install Cachet" in the address bar), and once installed it appears under "Open with…" for PDF files. On iPhone/iPad, use Safari's Share → Add to Home Screen.

Every push to `main` deploys to GitHub Pages at https://vladbrinza.github.io/cachet/ (`.github/workflows/pages.yml`). The workflow runs the unit tests and the build, then publishes `dist/`.

```bash
npm run preview
```

Serves the production build locally on http://localhost:4173, the way the e2e tests see it.

```bash
npx tsx scripts/make-icons.ts
```

Regenerates the PNG icons from `public/icons/icon.svg`.

```bash
npm run typecheck
```

Runs a strict TypeScript check, including the `.vue` files.

## Project layout

```
src/
  stores/       signatures (library, IndexedDB) and document (PDF, placements, undo)
  pdf/          render (pdf.js), coords (pure screen↔PDF maths), export (pdf-lib),
                inspect (encryption / existing signatures), ink (stroke drawing)
  platform/     the only code that touches files: web adapter today, native adapters later
  components/   SignaturePad, SignatureTray, PdfViewer, PdfPage, PlacedSignature, …
scripts/        fixture generator, pdf.js asset copier, third-party license collector
tests/unit      Vitest
tests/e2e       Playwright
```

Design choices and their reasons are in [DECISIONS.md](DECISIONS.md).

## How signatures are applied (and what they are not)

When you save, each placed signature is embedded as a PNG image and drawn into the page's content (flattened). Anyone who opens the file sees it, in any PDF viewer. Each distinct signature image is stored once, however many times it's placed. The rest of the document is copied as is.

These are **visual signatures**: an image of your handwriting, legally a "simple electronic signature" in most places. They are **not** certificate-based digital signatures (PAdES / PKCS#7). They don't prove who signed, and they don't lock the document against later changes. If the PDF you open already carries digital signatures, the app warns you before saving, because writing a changed copy invalidates them.

Password-protected PDFs can't be signed here; the app tells you so instead of opening them.

## Status

Work in progress. Phase 1 (web core) and phase 2 (installable offline PWA) are done. On desktop, the PWA is the app: install it from the browser on Windows or macOS. Native mobile builds are planned.

## License

[MIT](LICENSE) © 2026 Vlad Brinza.

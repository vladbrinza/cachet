# Decisions

Choices made while building Cachet that the handoff left open, with the reason for each. Newest phase last.

## Phase 1: web core

**Toolchain versions.** Vue 3.5, Vite 8, Pinia 3, pdfjs-dist 6.5, pdf-lib 1.17, Vitest 4, Playwright 1.66. TypeScript is pinned to 6.0 rather than 7: TS 7 is the native (Go) compiler, and `vue-tsc` still drives the JS compiler API.

**pdf.js legacy build.** `src/pdf/render.ts` imports `pdfjs-dist/legacy/build`. The modern build targets only the newest browsers. The legacy build also runs on older iPadOS Safari and on the macOS WKWebView that Tauri uses. It costs some bundle size.

**pdf.js data files are served locally.** CMaps, standard fonts, wasm decoders and ICC profiles are copied from `node_modules/pdfjs-dist` into `public/pdfjs/` by `scripts/copy-pdfjs-assets.mjs`, which runs on `postinstall`, `predev` and `prebuild`. The folder is git-ignored. Nothing is fetched from a CDN. QuickJS (used to run JavaScript inside PDFs) is left out, because we never run it.

**Placement rectangle semantics.** `Placement.x/y/width/height` is the axis-aligned box in the page's PDF user space, in points: the exact area the image covers. The image is always drawn upright as the user sees it. On a page with `/Rotate 90` or `/Rotate 270`, the image's visual width therefore runs along the box's *height*. `visualSize()` in `pdf/coords.ts` converts between the two. All screen↔PDF conversion goes through pdf.js `convertToPdfPoint` / `convertToViewportPoint`. Rectangles are converted by their corners, which is exact because page rotations are multiples of 90°.

**Export anchor.** pdf-lib draws an image with its bottom-left at (x, y) and rotates it counter-clockwise about that point. `exportDrawParams()` pre-rotates by the page's `/Rotate` and picks the corner of the box where the image's bottom-left lands (0°: bottom-left, 90°: bottom-right, 180°: top-right, 270°: top-left). Unit tests check all four rotations, with and without an offset CropBox, using real pdf.js viewports. They check that the image fills the box exactly and that its top-left lands at the box's top-left on screen.

**Encryption check uses pdf-lib, at open time.** pdf.js can display PDFs that only have an owner password, but pdf-lib can't write them correctly. A file is refused when pdf-lib reports it as encrypted, so we never accept a file we can't save. `@cantoo/pdf-lib` could decrypt some of these. It is a dev dependency, used only to generate the encrypted fixture. It isn't used at runtime, because pdf-lib handles everything else.

**"Already digitally signed" detection.** We warn if the AcroForm has `/SigFlags` bit 1, or if any field in the tree is `/FT /Sig` with a `/V` value. The warning appears when saving, and the user can continue. Saving rewrites the whole file (not an incremental update), so any existing signature becomes invalid. The warning says so.

**Placed signature images belong to the document.** When a signature is first placed, its PNG bytes are copied into the document store. Deleting that signature from the library (allowed at any time) never breaks the open document or its undo history.

**Undo/redo** stores snapshots of the placements array (it's small), capped at 200 steps. Quick keyboard nudges on the same item within 0.8 s merge into one step.

**Placing.** Choosing a signature in the tray arms it. The next click or tap on a page places it, centred on that point, 150 pt wide (shrunk to fit small pages), and then disarms. The new placement is selected and focused, so arrow keys work straight away. Escape cancels arming. Placements are kept inside the page when dragged, resized or nudged.

**Saving on the web.** In Chromium we use the File System Access save picker (`showSaveFilePicker`). Elsewhere a normal download is triggered. The picker is opened *before* the PDF is generated, because browsers only allow it right after a click. So `Platform.savePdf` takes a `produce()` callback instead of bytes. This is a small change from the interface in the handoff.

**Saving without placements** is blocked, with a message. A "signed copy" with nothing on it is almost certainly a mistake.

**Opening a new file with unsaved placements** asks before discarding them. On the web, closing the tab with unsaved placements triggers the browser's "leave site?" prompt.

**Lazy rendering.** One `IntersectionObserver` (root = the scroll container, margin = one screen above and below) decides which pages are "near". Only near pages have a canvas. Pages that scroll away have their canvas shrunk to 0×0, removed, and `page.cleanup()` called. Canvases are capped at 16 MP each (the iOS Safari limit). While zooming, the old canvas stretches with CSS until the new render, about 140 ms after the zoom settles, is ready to swap in.

**Signature capture.** Our own pointer-events canvas (`components/SignaturePad.vue`, plus `pdf/ink.ts`) rather than signature_pad. Points come from `getCoalescedEvents()` where available, and are smoothed with quadratic curves through midpoints. Pen pressure varies the width; mouse and touch use a constant width. Once a pen has been seen, touch input is ignored as palm rejection. The PNG is redrawn from the vector strokes at 3× the pad's CSS size, then trimmed with a small margin. The base stroke is 3.4 CSS px, which comes out at roughly 1.3 pt when a full-width signature is placed at 150 pt.

**Dark mode** applies to the app chrome only. The page, the signature pad surface and signature thumbnails stay white, because ink is dark.

**E2E pixel test.** Tests run against the production build (`vite preview`) with DPR 1 at 100 % zoom, so 1 pt = 1 canvas px. The test draws an "L"-shaped signature, places it, saves, then reopens the output in the app and compares canvases. It checks four things. Ink must be present inside the box shrunk by 2 pt. Not a single pixel may change outside the box grown by 2 pt. There must be ink in the bottom-left quadrant and none in the top-right, which catches flips and mirroring. Ink is measured as summed darkening rather than counting dark pixels: a ~1 pt line rendered under rotation is light and antialiased. Every test also fails if any request leaves the app's origin.

**Known npm audit notice.** `vite-plugin-pwa` → `workbox-build` → `glob`/`minimatch` reports moderate advisories. They are build-time only, with no runtime exposure. The only "fix" npm offers is downgrading the plugin.

## Phase 2: PWA

**Update strategy: prompt, not auto-reload.** `registerType: 'prompt'`. When a new version is deployed, the app shows "An update to Cachet is ready" with a Reload button. If signatures are placed but not saved, the message asks the user to save first. Auto-reloading could throw away someone's placements in the middle of signing.

**Everything is precached** (about 5 MB, 208 files): app code, the pdf.js worker, CMaps, standard fonts, wasm decoders and ICC profiles. The app needs no network after the first visit. The e2e test `pwa.spec.ts` checks this with the network switched off.

**File handler.** The manifest registers `application/pdf` / `.pdf` under `file_handlers`, with `launch_handler: focus-existing`. Files come in through `window.launchQueue` in `platform/web.ts`. Only Chromium desktop browsers (Chrome, Edge) support this. Elsewhere it is ignored.

**Service worker only in the web build.** `main.ts` skips registration inside a native shell (Tauri), which bundles its files anyway, and in dev mode.

**Icons** come from one SVG (`public/icons/icon.svg`). `scripts/make-icons.ts` renders it to PNGs with Playwright's Chromium, so no extra image tooling is needed. The maskable and Apple touch icons are full-bleed, with the artwork inside the safe zone.

**Not verified automatically:** installing in Edge (it is Chromium, the same engine the tests run on), and Safari's "Add to Home Screen". These need a manual check on real devices.

## Rename to Cachet

**The app is called Cachet** (title, manifest, header, messages, package name). The IndexedDB store keeps its old name, `pdf-sign`. Renaming it would orphan every signature already saved in a browser, and users never see it.

**Installed copies pick up the new name on their own.** The manifest `id` is `./`, unchanged, so browsers treat it as the same app and update the name with the next service-worker update.

## Hosting

**GitHub Pages, deployed by GitHub Actions.** The app is a static build with no server code, and the repo is public, so Pages hosts it for free over HTTPS, which the service worker needs. `.github/workflows/pages.yml` runs `npm test` and `npm run build` on every push to `main`, then publishes `dist/` with `actions/deploy-pages`. The Pages source is set to "GitHub Actions", so Jekyll never runs and no `.nojekyll` file is needed. The e2e tests are not part of the deploy; they still run locally before committing.

**Served from a sub-path** (`/cachet/`). The relative `base: './'` and the manifest's `./` scope and start URL already work there, so nothing in the build changed.

**Pages sends a 10-minute cache header on every file.** That doesn't delay updates: browsers check `sw.js` for a new version without the HTTP cache, and the update prompt follows as before. Pages can't set custom headers, and the app needs none.

## Signature storage

**Ask for persistent storage.** Signatures live in IndexedDB, which browsers treat as best-effort: they may clear it when the disk runs low, and Safari clears it after about 7 days without a visit in a normal tab. `navigator.storage.persist()` asks the browser to keep it. We ask after a signature is saved, and on startup when signatures already exist (they may have been saved before we asked, or the app has since been installed, which makes browsers more willing). We never ask while the library is empty, because Firefox shows a prompt and there's nothing to keep yet. Chrome and Safari decide silently. If the browser refuses or lacks the API, nothing changes for the user: signatures still save as before.

**Say so when the browser refuses.** If `persist()` returns false (or the API is missing), the tray shows a note under the heading: the browser may delete the signatures, and installing the app makes it more likely to keep them. It's a plain note, not an alert or a red error, because nothing has gone wrong yet, and Chrome refuses for most sites opened in a tab until they're installed or visited often. It isn't shown while the library is empty, and the red "can't be stored" error takes its place when storage fails outright. The request runs on every startup, so the note goes away once the browser changes its mind.

## License

**MIT.** The source was public but all rights reserved, so nobody could reuse or contribute to it. MIT lets anyone use, change and redistribute it, as long as the copyright notice stays. The full text is in `LICENSE`, and `package.json` declares it.

**Third-party licenses are generated at build time and shipped with the app.** The MIT, Apache-2.0 and BSD licenses of the code we bundle require passing on their copyright notices, so the build writes `third-party-licenses.txt` and the empty state links to it ("Open-source licenses"). A Vite plugin (`scripts/licenses.ts`) lists the packages whose modules actually end up in the bundle, not everything in `dependencies`, so the list can't drift from what ships. It adds the Workbox modules in the service worker by name, because vite-plugin-pwa builds the worker after the bundle; an e2e test fails if the worker contains a Workbox module the list lacks. It also includes the license files that come with the pdf.js fonts, CMaps and decoders we copy, minus QuickJS, which we don't ship. The build fails if a bundled package has no license file, since the copyright line only lives there. The file is plain text and precached, so it opens offline. No new dependency: rollup-plugin-license would do the same job, but it's another build tool to keep compatible with Vite's bundler, for about a hundred lines of code.

## Desktop distribution

**The PWA is the desktop app; no native desktop build.** Installed from Chrome or Edge on Windows, and from Safari ("Add to Dock") or Chrome on macOS, it already works offline, opens PDFs through "Open with" (Chromium) and is more likely to keep its signatures. A Tauri desktop build would add a second app to sign, package and update for little the PWA can't do. The Tauri hooks in `platform/` and `pwa.ts` stay, since native mobile builds may still use them.

**Microsoft Store through PWABuilder.** PWABuilder wraps the live Pages URL in an MSIX package that Partner Center accepts. The Store app loads the site, so pushes to `main` reach Store users through the usual update prompt; only manifest, icon or name changes need a new package. The package is tied to the URL, so moving to another domain means a new package, and signatures stay with the old origin.

**Given up:** a Mac App Store listing (it doesn't accept PWAs) and a custom "Sign with Cachet" right-click item (Windows and macOS only offer that to native apps). PDFs still reach Cachet through right-click → Open with on Windows.

// Builds third-party-licenses.txt: the license text of every package that
// ships inside the built app, which their licenses (MIT, Apache-2.0, BSD, …)
// require us to pass on. It is emitted during the bundle step, before
// vite-plugin-pwa writes the service worker, so it is precached and readable
// offline like the rest of the app.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

export const LICENSES_FILE = 'third-party-licenses.txt'

/**
 * Workbox modules bundled into the service worker. vite-plugin-pwa builds the
 * worker after the app bundle, so its modules can't be read from the bundle
 * here. The e2e tests check this list against the `workbox:<name>` markers in
 * the built worker, so a new one can't go unlisted.
 */
export const SERVICE_WORKER_PACKAGES = ['workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies']

const LICENSE_FILE = /^(licen[cs]e|copying|notice)([._-].*)?$/i

export interface PackageLicense {
  name: string
  version: string
  license: string
  /** Contents of the package's LICENSE / NOTICE files, in file-name order. */
  texts: string[]
}

/** The package directory a bundled module comes from, or null for app code and virtual modules. */
export function packageDir(moduleId: string): string | null {
  const id = moduleId.replace(/^\0/, '').split('?')[0].replace(/\\/g, '/')
  const at = id.lastIndexOf('/node_modules/')
  if (at < 0) return null
  const rest = id.slice(at + '/node_modules/'.length).split('/')
  const depth = rest[0].startsWith('@') ? 2 : 1
  if (rest.length <= depth) return null
  return id.slice(0, at + '/node_modules/'.length) + rest.slice(0, depth).join('/')
}

export function readPackageLicense(dir: string): PackageLicense {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const files = readdirSync(dir)
    .filter((f) => LICENSE_FILE.test(f))
    .sort()
  if (!files.length) {
    // MIT, BSD and Apache all require the copyright notice itself, which only
    // the package's own file carries; a name in package.json isn't enough.
    throw new Error(`${pkg.name}@${pkg.version} ships no LICENSE file (in ${dir}); add its notice by hand.`)
  }
  const raw = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'see text')
  // "(MIT AND Zlib)" reads better without the SPDX brackets.
  const license = raw.replace(/^\((.*)\)$/, '$1')
  return { name: pkg.name, version: pkg.version, license, texts: files.map((f) => readFileSync(join(dir, f), 'utf8').trim()) }
}

/** LICENSE files that sit next to data files we copy and ship (the pdf.js fonts, CMaps and decoders). */
export function readDataLicenses(dir: string, skip: RegExp): { path: string; text: string }[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .map((p) => p.replace(/\\/g, '/'))
    .filter((p) => LICENSE_FILE.test(p.split('/').pop()!) && !skip.test(p))
    .sort()
    .map((p) => ({ path: p, text: readFileSync(join(dir, p), 'utf8').trim() }))
}

const RULE = '='.repeat(78)

export function renderLicenses(packages: PackageLicense[], data: { path: string; text: string }[], dataLabel: string): string {
  const out = [
    'Cachet: third-party licenses',
    '',
    'Cachet itself is released under the MIT License (see LICENSE in the source).',
    'It includes the following open-source software, whose licenses are reproduced',
    'below as they require.',
    '',
    ...packages.map((p) => `  ${p.name} ${p.version} (${p.license})`),
    ...(data.length ? [`  ${dataLabel}`] : []),
  ]
  for (const p of packages) {
    out.push('', RULE, `${p.name} ${p.version}`, `License: ${p.license}`, RULE, '', p.texts.join('\n\n' + '-'.repeat(78) + '\n\n'))
  }
  if (data.length) {
    out.push('', RULE, dataLabel, RULE)
    for (const d of data) out.push('', `--- ${d.path} ---`, '', d.text)
  }
  return out.join('\n') + '\n'
}

export function thirdPartyLicenses(options: { root: string }): Plugin {
  const { root } = options
  return {
    name: 'cachet:third-party-licenses',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const dirs = new Set<string>()
      for (const item of Object.values(bundle)) {
        if (item.type !== 'chunk') continue
        for (const id of item.moduleIds ?? Object.keys(item.modules)) {
          const dir = packageDir(id)
          if (dir) dirs.add(dir)
        }
      }
      for (const name of SERVICE_WORKER_PACKAGES) {
        const dir = join(root, 'node_modules', name)
        if (!existsSync(dir)) this.error(`${name} isn't installed at ${dir}; the service worker bundles it.`)
        dirs.add(dir)
      }
      const packages = [...dirs].map(readPackageLicense)
      // Hoisting can leave two copies of one package; list each version once.
      const unique = [...new Map(packages.map((p) => [`${p.name}@${p.version}`, p])).values()].sort((a, b) =>
        a.name.localeCompare(b.name),
      )
      // Same filter as scripts/copy-pdfjs-assets.mjs: QuickJS isn't shipped.
      const data = readDataLicenses(join(root, 'public', 'pdfjs'), /quickjs/i)
      this.emitFile({
        type: 'asset',
        fileName: LICENSES_FILE,
        source: renderLicenses(unique, data, 'pdf.js data files (fonts, CMaps, image decoders, ICC profile)'),
      })
    },
  }
}

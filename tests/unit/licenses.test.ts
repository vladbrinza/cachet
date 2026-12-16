import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { packageDir, readPackageLicense, renderLicenses } from '../../scripts/licenses'

const ROOT = join(import.meta.dirname, '..', '..')

describe('packageDir', () => {
  it('finds the package a bundled module comes from', () => {
    expect(packageDir('/app/node_modules/pdf-lib/es/api/PDFDocument.js')).toBe('/app/node_modules/pdf-lib')
  })

  it('keeps the scope of a scoped package', () => {
    expect(packageDir('/app/node_modules/@vue/shared/dist/shared.esm-bundler.js')).toBe('/app/node_modules/@vue/shared')
  })

  it('uses the innermost package when one is nested in another', () => {
    expect(packageDir('/app/node_modules/a/node_modules/@b/c/index.js')).toBe('/app/node_modules/a/node_modules/@b/c')
  })

  it('drops queries and virtual-module prefixes', () => {
    expect(packageDir('\0/app/node_modules/pdfjs-dist/build/pdf.worker.min.mjs?url')).toBe('/app/node_modules/pdfjs-dist')
  })

  it('handles Windows paths', () => {
    expect(packageDir('C:\\app\\node_modules\\vue\\index.js')).toBe('C:/app/node_modules/vue')
  })

  it('returns null for app code and virtual modules', () => {
    expect(packageDir('/app/src/App.vue')).toBeNull()
    expect(packageDir('\0virtual:pwa-register')).toBeNull()
  })
})

describe('readPackageLicense', () => {
  it('reads the license text that carries the copyright notice', () => {
    const p = readPackageLicense(join(ROOT, 'node_modules', 'pdf-lib'))
    expect(p.name).toBe('pdf-lib')
    expect(p.license).toBe('MIT')
    expect(p.texts.join('\n')).toMatch(/Copyright/)
  })

  it('finds a British-spelt LICENCE file', () => {
    const p = readPackageLicense(join(ROOT, 'node_modules', 'idb-keyval'))
    expect(p.license).toBe('Apache-2.0')
    expect(p.texts[0]).toMatch(/Apache License/)
  })
})

describe('renderLicenses', () => {
  it('lists every package up front and then gives each one its text', () => {
    const text = renderLicenses(
      [
        { name: 'a', version: '1.0.0', license: 'MIT', texts: ['A text'] },
        { name: 'b', version: '2.0.0', license: 'Apache-2.0', texts: ['B license', 'B notice'] },
      ],
      [{ path: 'fonts/LICENSE', text: 'Font text' }],
      'data files',
    )
    expect(text).toContain('  a 1.0.0 (MIT)\n  b 2.0.0 (Apache-2.0)\n  data files\n')
    expect(text.indexOf('A text')).toBeLessThan(text.indexOf('B license'))
    expect(text).toContain('B notice')
    expect(text).toContain('--- fonts/LICENSE ---\n\nFont text')
  })
})

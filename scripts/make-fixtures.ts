/**
 * Generates the test PDFs into tests/fixtures/.
 *   npm run fixtures
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { ALL_FIXTURES, makeFixture } from './fixtures-lib'

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures')
await mkdir(outDir, { recursive: true })
for (const name of ALL_FIXTURES) {
  const bytes = await makeFixture(name)
  await writeFile(join(outDir, `${name}.pdf`), bytes)
  console.log(`${name}.pdf  ${(bytes.length / 1024).toFixed(1)} KiB`)
}

import { mkdir, writeFile, access } from 'node:fs/promises'
import { join } from 'node:path'
import { ALL_FIXTURES, makeFixture } from '../../scripts/fixtures-lib'

export const FIXTURE_DIR = join(import.meta.dirname, '..', 'fixtures')

/** Make sure every fixture PDF exists before the tests run. */
export default async function globalSetup() {
  await mkdir(FIXTURE_DIR, { recursive: true })
  for (const name of ALL_FIXTURES) {
    const file = join(FIXTURE_DIR, `${name}.pdf`)
    try {
      await access(file)
    } catch {
      await writeFile(file, await makeFixture(name))
    }
  }
}

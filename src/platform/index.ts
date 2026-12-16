import type { Platform } from './types'
import { webPlatform } from './web'

export type { OpenedPdf, Platform, SaveResult } from './types'
export { UserFacingError } from './types'

/**
 * The one place that decides which platform we're on. Native adapters are
 * loaded lazily so the web bundle never pulls in their code.
 */
let current: Promise<Platform> | null = null

export function getPlatform(): Promise<Platform> {
  current ??= Promise.resolve(webPlatform)
  return current
}

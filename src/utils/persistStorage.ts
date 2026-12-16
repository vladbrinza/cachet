type StorageApi = Pick<StorageManager, 'persist' | 'persisted'>

/**
 * Ask the browser to keep this site's storage (and so the saved signatures)
 * instead of clearing it when space runs low or the site goes unvisited.
 * Chrome and Safari decide silently; Firefox may show a prompt, once.
 * Resolves true if storage is persistent. Never throws: without the API, or
 * if the browser refuses, signatures still save, just as best-effort storage.
 */
export async function requestPersistentStorage(
  storage: StorageApi | undefined = globalThis.navigator?.storage,
): Promise<boolean> {
  if (!storage?.persist || !storage.persisted) return false
  try {
    if (await storage.persisted()) return true
    return await storage.persist()
  } catch {
    return false
  }
}

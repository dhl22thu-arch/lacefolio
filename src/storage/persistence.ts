/** Durability of on-device storage. Everything here is best effort and may be unsupported. */

export type PersistenceState = 'PERSISTED' | 'BEST_EFFORT' | 'UNSUPPORTED'

export async function persistenceState(): Promise<PersistenceState> {
  if (typeof navigator.storage?.persisted !== 'function') return 'UNSUPPORTED'
  try {
    return (await navigator.storage.persisted()) ? 'PERSISTED' : 'BEST_EFFORT'
  } catch {
    return 'UNSUPPORTED'
  }
}

/** Asks the browser not to evict the ledger. It may refuse, so the result has to be displayed. */
export async function requestPersistence(): Promise<PersistenceState> {
  const current = await persistenceState()
  if (current !== 'BEST_EFFORT' || typeof navigator.storage.persist !== 'function') return current
  try {
    return (await navigator.storage.persist()) ? 'PERSISTED' : 'BEST_EFFORT'
  } catch {
    return 'BEST_EFFORT'
  }
}

export interface StorageUsage {
  usage: number
  quota: number
}

export async function storageUsage(): Promise<StorageUsage | null> {
  if (typeof navigator.storage?.estimate !== 'function') return null
  try {
    const { usage, quota } = await navigator.storage.estimate()
    return usage === undefined || quota === undefined ? null : { usage, quota }
  } catch {
    return null
  }
}

import type { PlanSort } from '@/domain/selectors'
import type { Currency, Timestamp } from '@/domain/types'
import type { LacefolioDatabase } from './db'

/** Small settings and bookkeeping records. */

export type ThemePreference = 'system' | 'light' | 'dark'

/** Preferences that travel with a backup. Nothing here identifies the user. */
export interface Preferences {
  theme: ThemePreference
  defaultCurrency: Currency
  planSort: PlanSort
  planView: 'LIST' | 'TIMELINE'
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  defaultCurrency: 'CNY',
  planSort: 'DEADLINE',
  planView: 'LIST',
}

export type BackupFormat = 'light' | 'full'

export interface BackupCounts {
  items: number
  wishes: number
  plans: number
  owned: number
  cancelled: number
  entries: number
  /** Images contained in the file; always 0 for the light format. */
  photos: number
  /** Images referenced by records but absent from the file. */
  photosMissing: number
}

/**
 * What is known about a generated file. A resolved share or a started download is only a
 * hand-over: nothing but the user's own confirmation turns a file into a confirmed backup.
 */
export type ExportState = 'GENERATED' | 'SHARED' | 'SAVED' | 'CANCELLED' | 'FAILED' | 'CONFIRMED'

export interface ExportRecord {
  backupId: string
  format: BackupFormat
  /** Ledger revision contained in the file. */
  revision: number
  exportedAt: Timestamp
  fileName: string
  byteSize: number
  counts: BackupCounts
  state: ExportState
  /** The file left the app at least once, so the user can have received it. */
  handedOver: boolean
}

export interface Confirmation {
  backupId: string
  revision: number
  exportedAt: Timestamp
  confirmedAt: Timestamp
}

export interface BackupState {
  latest: Record<BackupFormat, ExportRecord | null>
  confirmed: Record<BackupFormat, Confirmation | null>
  snoozedUntil: Record<BackupFormat, Timestamp | null>
}

export const EMPTY_BACKUP_STATE: BackupState = {
  latest: { light: null, full: null },
  confirmed: { light: null, full: null },
  snoozedUntil: { light: null, full: null },
}

export interface RestoreRecord {
  backupId: string
  format: BackupFormat
  exportedAt: Timestamp
  restoredAt: Timestamp
}

export interface MetaValues {
  /** Increases with every change to records or photos. */
  ledger: { revision: number }
  preferences: Preferences
  /** Convenience only; stays on this device and is never exported. */
  backupEmail: string
  backup: BackupState
  lastRestore: RestoreRecord | null
  installHintDismissed: boolean
}

const DEFAULTS: MetaValues = {
  ledger: { revision: 0 },
  preferences: DEFAULT_PREFERENCES,
  backupEmail: '',
  backup: EMPTY_BACKUP_STATE,
  lastRestore: null,
  installHintDismissed: false,
}

export async function readMeta<Key extends keyof MetaValues>(
  db: LacefolioDatabase,
  key: Key,
): Promise<MetaValues[Key]> {
  const record = await db.meta.get(key)
  return record === undefined ? structuredClone(DEFAULTS[key]) : (record.value as MetaValues[Key])
}

export async function writeMeta<Key extends keyof MetaValues>(
  db: LacefolioDatabase,
  key: Key,
  value: MetaValues[Key],
): Promise<void> {
  await db.meta.put({ key, value })
}

/** Must run inside a read-write transaction that includes `meta`. */
export async function bumpRevision(db: LacefolioDatabase): Promise<number> {
  const { revision } = await readMeta(db, 'ledger')
  const next = revision + 1
  await writeMeta(db, 'ledger', { revision: next })
  return next
}

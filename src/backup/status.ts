import { daysBetween, deviceTimeZone, localDateInZone } from '@/domain/dates'
import type { Item, PhotoMeta, Timestamp } from '@/domain/types'
import type { Tombstone } from '@/storage/db'
import type { BackupFormat, BackupState, ExportRecord, ExportState, RestoreRecord } from '@/storage/meta'

/**
 * Decides what still needs a backup. Protection is tied to ledger revisions: a confirmation
 * covers exactly the revision inside the confirmed file and nothing that happened later.
 */

export const LIGHT_BACKUP_DAYS = 7
export const LIGHT_BACKUP_CHANGES = 10
export const FULL_BACKUP_DAYS = 30

export const EXPORT_STATE_LABELS: Record<ExportState, string> = {
  GENERATED: '已生成',
  SHARED: '已调用分享',
  SAVED: '已发起保存',
  CANCELLED: '已取消',
  FAILED: '分享未成功',
  CONFIRMED: '用户确认已保存或收到',
}

export interface LedgerContents {
  items: Pick<Item, 'id' | 'revision' | 'createdRevision' | 'createdAt'>[]
  photos: Pick<PhotoMeta, 'id' | 'revision' | 'createdAt'>[]
  tombstones: Tombstone[]
}

/** Distinct records and photos that differ from the state at the given revision. */
export function changesSince(contents: LedgerContents, revision: number): { records: number; photos: number } {
  const deleted = (kind: Tombstone['kind']) =>
    contents.tombstones.filter(
      (entry) => entry.kind === kind && entry.revision > revision && entry.createdRevision <= revision,
    ).length
  return {
    records: contents.items.filter((item) => item.revision > revision).length + deleted('item'),
    photos: contents.photos.filter((photo) => photo.revision > revision).length + deleted('photo'),
  }
}

export interface BackupStatus {
  /** Records changed since the newest confirmed backup of either format; both contain all records. */
  records: number
  /** Photos changed since the last confirmed full backup. A light backup never lowers this. */
  photos: number
  /** The format worth suggesting now, or `null`. */
  suggestion: BackupFormat | null
}

export function evaluateBackup(
  contents: LedgerContents,
  state: BackupState,
  now: Date,
  lastRestore: RestoreRecord | null = null,
  timeZone = deviceTimeZone(),
): BackupStatus {
  const { light, full } = state.confirmed
  const newest = [light, full].reduce((best, entry) => ((entry?.revision ?? -1) > (best?.revision ?? -1) ? entry : best))

  const { records } = changesSince(contents, newest?.revision ?? 0)
  const { photos } = changesSince(contents, full?.revision ?? 0)

  const today = localDateInZone(now, timeZone)
  const daysSince = (timestamp: Timestamp | null) =>
    timestamp === null ? 0 : daysBetween(localDateInZone(new Date(timestamp), timeZone), today)
  /** Without any confirmation the clock starts with the first data on this device. */
  const firstData = (dates: Timestamp[]) => lastRestore?.restoredAt ?? dates.reduce<Timestamp | null>(earliest, null)
  const snoozed = (format: BackupFormat) => {
    const until = state.snoozedUntil[format]
    return until !== null && now.getTime() < new Date(until).getTime()
  }

  const fullDays = daysSince(full?.exportedAt ?? firstData(contents.photos.map((photo) => photo.createdAt)))
  if (photos > 0 && fullDays >= FULL_BACKUP_DAYS && !snoozed('full')) return { records, photos, suggestion: 'full' }

  const lightDays = daysSince(newest?.exportedAt ?? firstData(contents.items.map((item) => item.createdAt)))
  const lightDue = records >= LIGHT_BACKUP_CHANGES || (records > 0 && lightDays >= LIGHT_BACKUP_DAYS)
  return { records, photos, suggestion: lightDue && !snoozed('light') ? 'light' : null }
}

function earliest(best: Timestamp | null, candidate: Timestamp): Timestamp {
  return best === null || candidate < best ? candidate : best
}

// ---------------------------------------------------------------------------
// Export states. None of these transitions except `confirmExport` touches a confirmation.

export function rememberExport(state: BackupState, record: ExportRecord): BackupState {
  return { ...state, latest: { ...state.latest, [record.format]: record } }
}

/** Notes what happened to a generated file. Events for a file that was replaced are ignored. */
export function markExport(
  state: BackupState,
  backupId: string,
  event: Exclude<ExportState, 'GENERATED' | 'CONFIRMED'>,
): BackupState {
  const record = findExport(state, backupId)
  if (!record) return state
  const handedOver = record.handedOver || event === 'SHARED' || event === 'SAVED'
  return rememberExport(state, { ...record, state: event, handedOver })
}

/** Only the user can confirm, and only for a file that actually left the app. */
export function confirmExport(state: BackupState, backupId: string, now: Timestamp): BackupState {
  const record = findExport(state, backupId)
  if (!record?.handedOver) return state
  const { format, revision, exportedAt } = record
  return {
    ...rememberExport(state, { ...record, state: 'CONFIRMED' }),
    confirmed: { ...state.confirmed, [format]: { backupId, revision, exportedAt, confirmedAt: now } },
    snoozedUntil: { ...state.snoozedUntil, [format]: null },
  }
}

export function snooze(state: BackupState, format: BackupFormat, until: Timestamp): BackupState {
  return { ...state, snoozedUntil: { ...state.snoozedUntil, [format]: until } }
}

function findExport(state: BackupState, backupId: string): ExportRecord | null {
  return [state.latest.light, state.latest.full].find((record) => record?.backupId === backupId) ?? null
}

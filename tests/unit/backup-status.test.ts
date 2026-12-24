import { describe, expect, it } from 'vitest'
import {
  changesSince,
  confirmExport,
  evaluateBackup,
  markExport,
  rememberExport,
  snooze,
  type LedgerContents,
} from '@/backup/status'
import { buildLightBackup, readSnapshot } from '@/backup/export'
import { canShareFile, shareFile } from '@/shared/share'
import { deleteItem } from '@/storage/ledgerRepository'
import { EMPTY_BACKUP_STATE, type BackupFormat, type BackupState, type ExportRecord } from '@/storage/meta'
import type { LacefolioDatabase } from '@/storage/db'
import { addItem, change, makePhoto, openDevice } from '../support/device'
import { makeItem, NOW } from '../support/factories'

const now = new Date(NOW)
const zone = 'Asia/Shanghai'

function record(format: BackupFormat, revision: number, overrides: Partial<ExportRecord> = {}): ExportRecord {
  return {
    backupId: `${format}-${revision}`,
    format,
    revision,
    exportedAt: NOW,
    fileName: 'Lacefolio.json',
    byteSize: 1,
    counts: { items: 0, wishes: 0, plans: 0, owned: 0, cancelled: 0, entries: 0, photos: 0, photosMissing: 0 },
    state: 'GENERATED',
    handedOver: false,
    ...overrides,
  }
}

/** Generates, hands over and confirms a backup of the given revision. */
function confirmed(state: BackupState, format: BackupFormat, revision: number, exportedAt = NOW): BackupState {
  const entry = record(format, revision, { exportedAt })
  return confirmExport(markExport(rememberExport(state, entry), entry.backupId, 'SAVED'), entry.backupId, NOW)
}

async function contents(db: LacefolioDatabase): Promise<LedgerContents> {
  return {
    items: await db.items.toArray(),
    photos: await db.photos.toArray(),
    tombstones: await db.tombstones.toArray(),
  }
}

const evaluate = (data: LedgerContents, state: BackupState, at = now) => evaluateBackup(data, state, at, null, zone)

describe('acceptance 16: nothing but the user confirms a backup', () => {
  const base = rememberExport(confirmed(EMPTY_BACKUP_STATE, 'light', 1), record('light', 5))
  const id = 'light-5'

  it.each([
    ['cancelled sharing', 'CANCELLED', false],
    ['failed sharing', 'FAILED', false],
    ['a resolved share', 'SHARED', true],
    ['a started download', 'SAVED', true],
  ] as const)('%s keeps the previous confirmation', (_name, event, handedOver) => {
    const state = markExport(base, id, event)
    expect(state.latest.light).toMatchObject({ state: event, handedOver })
    expect(state.confirmed.light).toMatchObject({ backupId: 'light-1', revision: 1 })
  })

  it('cannot confirm a file that never left the app', () => {
    expect(confirmExport(base, id, NOW)).toBe(base)
    expect(confirmExport(markExport(base, id, 'CANCELLED'), id, NOW).confirmed.light?.revision).toBe(1)
  })

  it('confirms only on the explicit action', () => {
    const state = confirmExport(markExport(base, id, 'SHARED'), id, NOW)
    expect(state.latest.light?.state).toBe('CONFIRMED')
    expect(state.confirmed.light).toEqual({ backupId: id, revision: 5, exportedAt: NOW, confirmedAt: NOW })
    expect(state.confirmed.full).toBeNull()
  })

  it('stays confirmable when a second attempt is cancelled after a first hand-over', () => {
    const state = markExport(markExport(base, id, 'SAVED'), id, 'CANCELLED')
    expect(state.latest.light).toMatchObject({ state: 'CANCELLED', handedOver: true })
    expect(confirmExport(state, id, NOW).confirmed.light?.revision).toBe(5)
  })

  it('ignores events for a file that has been replaced', () => {
    expect(markExport(base, 'light-1', 'SHARED')).toBe(base)
  })
})

describe('sharing files', () => {
  const file = new File(['{}'], 'Lacefolio.json', { type: 'application/json' })
  const failure = (name: string) => () => Promise.reject(new DOMException('no', name))

  it('asks the browser about the exact file', () => {
    const asked: ShareData[] = []
    const target = { share: async () => {}, canShare: (data?: ShareData) => (asked.push(data!), true) }
    expect(canShareFile(file, target)).toBe(true)
    expect(asked[0]?.files?.[0]).toBe(file)
    expect(canShareFile(file, {})).toBe(false)
    expect(canShareFile(file, { share: async () => {} })).toBe(false)
    expect(canShareFile(file, { share: async () => {}, canShare: () => false })).toBe(false)
    expect(canShareFile(file, { share: async () => {}, canShare: () => { throw new TypeError('no') } })).toBe(false)
  })

  it('separates every outcome', async () => {
    expect(await shareFile(file, {})).toBe('BLOCKED')
    expect(await shareFile(file, { share: async () => {} })).toBe('SHARED')
    expect(await shareFile(file, { share: failure('AbortError') })).toBe('CANCELLED')
    expect(await shareFile(file, { share: failure('NotAllowedError') })).toBe('BLOCKED')
    expect(await shareFile(file, { share: failure('DataError') })).toBe('FAILED')
  })
})

describe('acceptance 17: revisions decide what is protected', () => {
  it('confirming an older export leaves later edits pending', async () => {
    const db = openDevice()
    const first = await addItem(db, makeItem())
    await addItem(db, makeItem())
    const exported = buildLightBackup(await readSnapshot(db), { backupId: 'older', now, appVersion: '1' }).record
    let state = rememberExport(EMPTY_BACKUP_STATE, exported)
    // Edits made between the export and its confirmation.
    await change(db, first, (current) => ({ ...current, name: '后来改了名字' }))
    await addItem(db, makeItem())
    state = confirmExport(markExport(state, 'older', 'SHARED'), 'older', NOW)
    expect(evaluate(await contents(db), state)).toMatchObject({ records: 2 })
  })

  it('a light backup never clears pending photos, a full one clears both', async () => {
    const db = openDevice()
    const photo = await makePhoto(1)
    await addItem(db, makeItem({ photoIds: [photo.meta.id] }), [photo])
    const data = await contents(db)
    expect(evaluate(data, EMPTY_BACKUP_STATE)).toMatchObject({ records: 1, photos: 1 })
    expect(evaluate(data, confirmed(EMPTY_BACKUP_STATE, 'light', 1))).toMatchObject({ records: 0, photos: 1 })
    expect(evaluate(data, confirmed(EMPTY_BACKUP_STATE, 'full', 1))).toMatchObject({ records: 0, photos: 0 })
  })

  it('counts distinct records and includes deletions', async () => {
    const db = openDevice()
    let item = await addItem(db, makeItem())
    const deleted = await addItem(db, makeItem())
    const baseline = deleted.revision
    item = await change(db, item, (current) => ({ ...current, name: '第一次修改' }))
    await change(db, item, (current) => ({ ...current, name: '第二次修改' }))
    await deleteItem(db, { id: deleted.id, expectedRevision: deleted.revision })
    expect(changesSince(await contents(db), baseline)).toEqual({ records: 2, photos: 0 })
    // A record that was added and deleted after the backup leaves nothing to protect.
    const temporary = await addItem(db, makeItem())
    await deleteItem(db, { id: temporary.id, expectedRevision: temporary.revision })
    expect(changesSince(await contents(db), baseline)).toEqual({ records: 2, photos: 0 })
  })
})

describe('reminders', () => {
  const items = (count: number, createdAt = NOW) =>
    Array.from({ length: count }, (_, index) => ({ id: `i${index}`, revision: index + 1, createdRevision: index + 1, createdAt }))
  const data = (count: number, createdAt?: string): LedgerContents => ({ items: items(count, createdAt), photos: [], tombstones: [] })
  const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000)

  it('suggests a light backup after 10 changed records', () => {
    expect(evaluate(data(9), EMPTY_BACKUP_STATE).suggestion).toBeNull()
    expect(evaluate(data(10), EMPTY_BACKUP_STATE).suggestion).toBe('light')
  })

  it('suggests a light backup after 7 days when something changed', () => {
    const state = confirmed(EMPTY_BACKUP_STATE, 'light', 1)
    expect(evaluate(data(2), state, inDays(6)).suggestion).toBeNull()
    expect(evaluate(data(2), state, inDays(7)).suggestion).toBe('light')
    expect(evaluate(data(1), state, inDays(60)).suggestion).toBeNull()
    expect(evaluate(data(1), EMPTY_BACKUP_STATE, inDays(7)).suggestion).toBe('light')
    expect(evaluate(data(0), EMPTY_BACKUP_STATE, inDays(7)).suggestion).toBeNull()
  })

  it('suggests a full backup after 30 days only when photos changed', () => {
    const withPhoto = { ...data(1), photos: [{ id: 'p', revision: 1, createdAt: NOW }] }
    const lightOnly = confirmed(EMPTY_BACKUP_STATE, 'light', 1, inDays(30).toISOString())
    expect(evaluate(withPhoto, lightOnly, inDays(29)).suggestion).toBeNull()
    expect(evaluate(withPhoto, lightOnly, inDays(30)).suggestion).toBe('full')
    expect(evaluate(withPhoto, confirmed(lightOnly, 'full', 1), inDays(90)).suggestion).toBeNull()
  })

  it('can be snoozed without hiding the unprotected count', () => {
    const state = snooze(EMPTY_BACKUP_STATE, 'light', inDays(3).toISOString())
    expect(evaluate(data(12), state, inDays(1))).toEqual({ records: 12, photos: 0, suggestion: null })
    expect(evaluate(data(12), state, inDays(3)).suggestion).toBe('light')
  })
})

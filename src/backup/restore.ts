import { computeFinance } from '@/domain/finance'
import { addToTotals, type CurrencyTotals } from '@/domain/money'
import type { Item, PhotoMeta, Timestamp } from '@/domain/types'
import { toArrayBuffer } from '@/shared/bytes'
import type { LacefolioDatabase, Tombstone } from '@/storage/db'
import { readMeta, writeMeta } from '@/storage/meta'
import type { Snapshot } from './export'
import { BackupError, referencedPhotoIds } from './format'
import type { ParsedBackup } from './import'

/** What a restore would do, shown before anything is written. */
export interface RestorePreview {
  /** Net payments and open amounts inside the backup, computed by the shared finance module. */
  netPaid: CurrencyTotals
  outstanding: CurrencyTotals
  /** Records whose open amount is unknown and therefore missing from `outstanding`. */
  unconfirmed: number
  photos: {
    /** Photos that records in the backup refer to. */
    referenced: number
    /** Of those, contained in the file. */
    included: number
    /** Of those, not in the file but still on this device. */
    local: number
    /** Of those, unavailable everywhere; records show a placeholder. */
    missing: number
  }
  local: {
    items: number
    /** Records that are newer on this device than in the backup and would be overwritten. */
    newer: number
    /** Records that exist only on this device and would be removed. */
    onlyHere: number
    /** Photos that stay on this device although no restored record uses them. */
    unusedPhotos: number
  }
  /** The ledger revision this preview is based on. */
  localRevision: number
}

export function previewRestore(backup: ParsedBackup, local: Snapshot): RestorePreview {
  const { items } = backup.document.data
  const netPaid: CurrencyTotals = {}
  const outstanding: CurrencyTotals = {}
  let unconfirmed = 0
  for (const item of items) {
    const finance = computeFinance(item)
    if (finance.netPaid > 0) addToTotals(netPaid, item.currency, finance.netPaid)
    if (finance.outstanding === null) unconfirmed += 1
    if (finance.outstandingKnown > 0) addToTotals(outstanding, item.currency, finance.outstandingKnown)
  }

  const referenced = referencedPhotoIds(items)
  const localPhotos = new Set(local.photos.map((photo) => photo.id))
  const notIncluded = [...referenced].filter((id) => !backup.images.has(id))
  const onDevice = notIncluded.filter((id) => localPhotos.has(id)).length

  const restored = new Map(items.map((item) => [item.id, item]))
  return {
    netPaid,
    outstanding,
    unconfirmed,
    photos: {
      referenced: referenced.size,
      included: referenced.size - notIncluded.length,
      local: onDevice,
      missing: notIncluded.length - onDevice,
    },
    local: {
      items: local.items.length,
      newer: local.items.filter((item) => item.updatedAt > (restored.get(item.id)?.updatedAt ?? item.updatedAt)).length,
      onlyHere: local.items.filter((item) => !restored.has(item.id)).length,
      unusedPhotos: local.photos.filter((photo) => !referenced.has(photo.id)).length,
    },
    localRevision: local.revision,
  }
}

/**
 * Replaces the ledger with a validated backup in one transaction.
 *
 * - Records are replaced by id, so importing the same file twice changes nothing twice.
 * - Local photos are never deleted; the ones without a record stay available in the settings.
 * - Every restored record counts as changed. Restoring is not a backup, so confirmations made
 *   earlier must not make the restored state look protected.
 * - If anything fails, IndexedDB rolls the whole transaction back.
 */
export async function commitRestore(
  db: LacefolioDatabase,
  backup: ParsedBackup,
  options: { expectedRevision: number; now: Timestamp },
): Promise<void> {
  const { document, images } = backup
  const tables = [db.items, db.photos, db.photoFiles, db.thumbnails, db.tombstones, db.meta]
  await db.transaction('rw', tables, async () => {
    const { revision: localRevision } = await readMeta(db, 'ledger')
    if (localRevision !== options.expectedRevision) {
      throw new BackupError('LEDGER_CHANGED', '预览之后账本又有新的修改，所以没有恢复。请核对新的预览后再试。')
    }
    const revision = Math.max(localRevision, document.snapshotRevision) + 1
    const localItems = new Map((await db.items.toArray()).map((item) => [item.id, item]))
    const restoredIds = new Set(document.data.items.map((item) => item.id))

    const removed = [...localItems.values()].filter((item) => !restoredIds.has(item.id))
    await db.tombstones.bulkPut(
      removed.map(
        (item): Tombstone => ({
          key: `item:${item.id}`,
          kind: 'item',
          revision,
          createdRevision: item.createdRevision,
        }),
      ),
    )
    await db.tombstones.bulkDelete([...restoredIds].map((id) => `item:${id}`))
    await db.items.clear()
    await db.items.bulkAdd(
      document.data.items.map(
        (item): Item => ({ ...item, revision, createdRevision: localItems.get(item.id)?.createdRevision ?? revision }),
      ),
    )

    for (const photo of document.data.photos) {
      const bytes = images.get(photo.id)
      if (bytes) await restorePhoto(db, photo, bytes, revision)
    }

    await writeMeta(db, 'ledger', { revision })
    await writeMeta(db, 'preferences', document.data.preferences)
    await writeMeta(db, 'lastRestore', {
      backupId: document.backupId,
      format: document.format,
      exportedAt: document.exportedAt,
      restoredAt: options.now,
    })
  })
}

async function restorePhoto(
  db: LacefolioDatabase,
  photo: PhotoMeta,
  bytes: Uint8Array<ArrayBuffer>,
  revision: number,
): Promise<void> {
  const existing = await db.photos.get(photo.id)
  const file = await db.photoFiles.get(photo.id)
  // An id always means the same image, so an intact local copy does not have to be rewritten.
  if (existing?.sha256 === photo.sha256 && file?.bytes.byteLength === photo.byteSize) return
  await db.photos.put({ ...photo, revision })
  await db.photoFiles.put({ id: photo.id, type: photo.type, bytes: toArrayBuffer(bytes) })
  // Thumbnails are derived data; the photo module recreates them on first use.
  await db.thumbnails.delete(photo.id)
  await db.tombstones.delete(`photo:${photo.id}`)
}

import { assertEditAllowed, assertItemInvariants } from '@/domain/item'
import { wasApplied } from '@/domain/ledger'
import type { Item, PhotoMeta } from '@/domain/types'
import type { DraftPhoto, LacefolioDatabase } from './db'
import { ConflictError } from './errors'
import { bumpRevision } from './meta'

/**
 * Every change to the ledger goes through this module. Each function is one transaction: either
 * the record, its photos, the deletion marker and the revision all change, or nothing does.
 */

export type NewPhoto = Pick<DraftPhoto, 'meta' | 'bytes' | 'thumbnail'>

/** Records are plain JSON by design; this also strips Vue proxies, which IndexedDB cannot clone. */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function ledgerTables(db: LacefolioDatabase) {
  return [db.items, db.photos, db.photoFiles, db.thumbnails, db.tombstones, db.meta]
}

/** Creates a record. Repeating the call with the same id returns the stored record. */
export async function createItem(
  db: LacefolioDatabase,
  item: Item,
  options: { photos?: NewPhoto[]; now: string },
): Promise<Item> {
  const plain = toPlain(item)
  assertItemInvariants(plain)
  return db.transaction('rw', ledgerTables(db), async () => {
    const existing = await db.items.get(plain.id)
    if (existing) return existing
    const revision = await bumpRevision(db)
    const stored: Item = {
      ...plain,
      createdAt: options.now,
      updatedAt: options.now,
      revision,
      createdRevision: revision,
    }
    await addPhotos(db, stored, options.photos ?? [], revision)
    await db.items.add(stored)
    return stored
  })
}

export interface ItemChange {
  id: string
  /** The revision the user was looking at. A different one means the change must be reviewed. */
  expectedRevision: number
  /** Set for ledger operations, so that a retry after success is recognised. */
  operationId?: string
  change: (current: Item) => Item
  photos?: NewPhoto[]
  now: string
}

/** Applies a pure change to the current record, or throws ConflictError without writing. */
export async function updateItem(db: LacefolioDatabase, input: ItemChange): Promise<Item> {
  return db.transaction('rw', ledgerTables(db), async () => {
    const current = await db.items.get(input.id)
    if (!current) throw new ConflictError(null)
    // Checked before the revision: a retry of a successful save must succeed, not conflict.
    if (input.operationId !== undefined && wasApplied(current, input.operationId)) return current
    if (current.revision !== input.expectedRevision) throw new ConflictError(current)

    const changed = toPlain(input.change(current))
    if (JSON.stringify(changed) === JSON.stringify(current)) return current
    assertEditAllowed(current, changed)
    assertItemInvariants(changed)

    const revision = await bumpRevision(db)
    const stored: Item = {
      ...changed,
      id: current.id,
      createdAt: current.createdAt,
      createdRevision: current.createdRevision,
      updatedAt: input.now,
      revision,
    }
    await addPhotos(db, stored, input.photos ?? [], revision)
    await db.items.put(stored)
    await removeUnreferencedPhotos(
      db,
      current.photoIds.filter((id) => !stored.photoIds.includes(id)),
      revision,
    )
    return stored
  })
}

export async function deleteItem(
  db: LacefolioDatabase,
  input: { id: string; expectedRevision: number },
): Promise<void> {
  await db.transaction('rw', ledgerTables(db), async () => {
    const current = await db.items.get(input.id)
    if (!current) return
    if (current.revision !== input.expectedRevision) throw new ConflictError(current)
    const revision = await bumpRevision(db)
    await db.items.delete(current.id)
    await db.tombstones.put({
      key: `item:${current.id}`,
      kind: 'item',
      revision,
      createdRevision: current.createdRevision,
    })
    await removeUnreferencedPhotos(db, current.photoIds, revision)
  })
}

async function addPhotos(db: LacefolioDatabase, item: Item, photos: NewPhoto[], revision: number): Promise<void> {
  for (const photo of photos) {
    const { id, type } = photo.meta
    // Photos that were picked and then removed again in the form are simply not stored.
    if (!item.photoIds.includes(id) || (await db.photos.get(id))) continue
    const meta: PhotoMeta = { ...toPlain(photo.meta), revision }
    await db.photos.add(meta)
    await db.photoFiles.add({ id, type, bytes: photo.bytes })
    await db.thumbnails.add({ id, type: 'image/jpeg', bytes: photo.thumbnail })
  }
}

/** Two purchases of the same design may share photos, so a photo goes only with its last record. */
async function removeUnreferencedPhotos(db: LacefolioDatabase, ids: string[], revision: number): Promise<void> {
  for (const id of ids) {
    if ((await db.items.where('photoIds').equals(id).count()) > 0) continue
    await deletePhoto(db, id, revision)
  }
}

async function deletePhoto(db: LacefolioDatabase, id: string, revision: number): Promise<void> {
  const meta = await db.photos.get(id)
  if (!meta) return
  await db.photos.delete(id)
  await db.photoFiles.delete(id)
  await db.thumbnails.delete(id)
  await db.tombstones.put({ key: `photo:${id}`, kind: 'photo', revision, createdRevision: meta.revision })
}

/** Retained photos that no record uses, for example after restoring an older backup. */
export async function listUnreferencedPhotos(db: LacefolioDatabase): Promise<PhotoMeta[]> {
  return db.transaction('r', [db.items, db.photos], async () => {
    const used = new Set((await db.items.orderBy('photoIds').uniqueKeys()) as string[])
    return (await db.photos.toArray()).filter((photo) => !used.has(photo.id))
  })
}

/** Deletes the given photos after the user confirmed it, skipping any that are in use again. */
export async function deleteUnreferencedPhotos(db: LacefolioDatabase, ids: string[]): Promise<void> {
  await db.transaction('rw', ledgerTables(db), async () => {
    const revision = await bumpRevision(db)
    await removeUnreferencedPhotos(db, ids, revision)
  })
}

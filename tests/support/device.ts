import { createItem, updateItem, type NewPhoto } from '@/storage/ledgerRepository'
import type { Item, PhotoMeta } from '@/domain/types'
import { sha256Hex } from '@/shared/bytes'
import { LacefolioDatabase } from '@/storage/db'
import { nextId, NOW } from './factories'

/** Each database stands for one device. */
export function openDevice(): LacefolioDatabase {
  return new LacefolioDatabase(nextId('device'))
}

/** A tiny byte sequence with a JPEG signature; the content is unique per seed. */
export async function makePhoto(seed: number, size = 64): Promise<NewPhoto> {
  const bytes = new Uint8Array(size).map((_, index) => (index * 31 + seed * 17) % 256)
  bytes.set([0xff, 0xd8, 0xff, 0xe0, seed % 256])
  const meta: Omit<PhotoMeta, 'revision'> = {
    id: nextId('photo'),
    type: 'image/jpeg',
    width: 30,
    height: 40,
    byteSize: size,
    sha256: await sha256Hex(bytes),
    createdAt: NOW,
  }
  return { meta, bytes: bytes.buffer, thumbnail: new Uint8Array([0xff, 0xd8, 0xff, seed]).buffer }
}

export async function addItem(db: LacefolioDatabase, item: Item, photos: NewPhoto[] = []): Promise<Item> {
  return createItem(db, item, { photos, now: NOW })
}

export async function change(
  db: LacefolioDatabase,
  item: Item,
  apply: (current: Item) => Item,
  options: { operationId?: string; photos?: NewPhoto[]; now?: string } = {},
): Promise<Item> {
  return updateItem(db, {
    id: item.id,
    expectedRevision: item.revision,
    change: apply,
    now: options.now ?? NOW,
    ...(options.operationId === undefined ? {} : { operationId: options.operationId }),
    ...(options.photos === undefined ? {} : { photos: options.photos }),
  })
}

/** Everything stored on a device, for before/after comparisons. */
export async function dump(db: LacefolioDatabase) {
  return {
    items: await db.items.toArray(),
    photos: await db.photos.toArray(),
    photoFiles: (await db.photoFiles.toArray()).map((file) => ({ ...file, bytes: [...new Uint8Array(file.bytes)] })),
    thumbnails: (await db.thumbnails.toArray()).map((file) => file.id),
    tombstones: await db.tombstones.toArray(),
    meta: await db.meta.toArray(),
  }
}

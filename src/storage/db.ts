import Dexie, { type EntityTable } from 'dexie'
import type { ItemForm } from '@/domain/form'
import { SHOP_DEFAULTS } from '@/domain/item'
import type { Item, PhotoMeta, Timestamp } from '@/domain/types'

/**
 * Image bytes. They are stored as ArrayBuffer because WebKit refuses Blobs in IndexedDB in private
 * browsing and can fail to persist them under memory pressure. The photo module converts from and
 * to Blob, so nothing else needs to know.
 */
export interface PhotoFile {
  id: string
  type: string
  bytes: ArrayBuffer
}

/** Remembers a deletion so that it still counts as an unprotected change. */
export interface Tombstone {
  /** `item:<id>` or `photo:<id>` */
  key: string
  kind: 'item' | 'photo'
  revision: number
  /** When the deleted record first appeared; a record no backup ever saw needs no protection. */
  createdRevision: number
}

/** Unsaved form input, kept so that a closed or reloaded app does not lose typing. */
export interface FormDraft {
  key: string
  form: ItemForm
  /** The form as it was first shown, needed to merge after a conflict. */
  base: ItemForm
  baseRevision: number | null
  /** Id the record will get, so that a retried save cannot create it twice. */
  itemId: string
  savedAt: Timestamp
}

/** A photo that was picked but whose record has not been saved yet. */
export interface DraftPhoto {
  id: string
  draftKey: string
  meta: Omit<PhotoMeta, 'revision'>
  bytes: ArrayBuffer
  thumbnail: ArrayBuffer
}

export interface MetaRecord {
  key: string
  value: unknown
}

export class LacefolioDatabase extends Dexie {
  items!: EntityTable<Item, 'id'>
  photos!: EntityTable<PhotoMeta, 'id'>
  photoFiles!: EntityTable<PhotoFile, 'id'>
  thumbnails!: EntityTable<PhotoFile, 'id'>
  tombstones!: EntityTable<Tombstone, 'key'>
  drafts!: EntityTable<FormDraft, 'key'>
  draftPhotos!: EntityTable<DraftPhoto, 'id'>
  meta!: EntityTable<MetaRecord, 'key'>

  constructor(name = 'lacefolio') {
    super(name)
    this.version(1).stores({
      items: 'id, *photoIds',
      photos: 'id',
      photoFiles: 'id',
      thumbnails: 'id',
      tombstones: 'key',
      drafts: 'key',
      draftPhotos: 'id, draftKey',
      meta: 'key',
    })
    // Records from older versions stay untouched on the device. Whatever they lack is filled in each
    // time they are read, so every part of the app, backups included, only ever sees complete ones.
    this.items.hook('reading', (stored: Item | undefined) => stored && { ...SHOP_DEFAULTS, ...stored })
  }
}

export const db = new LacefolioDatabase()

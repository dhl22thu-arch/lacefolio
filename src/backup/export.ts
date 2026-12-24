import { strToU8, Zip, ZipDeflate } from 'fflate'
import type { Item, PhotoMeta } from '@/domain/types'
import { sha256Hex } from '@/shared/bytes'
import type { LacefolioDatabase } from '@/storage/db'
import { readMeta, type BackupFormat, type ExportRecord, type Preferences } from '@/storage/meta'
import {
  ARCHIVE_KIND,
  BACKUP_KIND,
  backupFileName,
  BackupError,
  countRecords,
  DATA_PATH,
  imagePath,
  MANIFEST_PATH,
  referencedPhotoIds,
  SCHEMA_VERSION,
  type ArchiveFile,
  type ArchiveManifest,
  type BackupDocument,
} from './format'

/** A consistent view of the ledger at one revision. */
export interface Snapshot {
  revision: number
  items: Item[]
  photos: PhotoMeta[]
  preferences: Preferences
}

export async function readSnapshot(db: LacefolioDatabase): Promise<Snapshot> {
  return db.transaction('r', [db.items, db.photos, db.meta], async () => ({
    revision: (await readMeta(db, 'ledger')).revision,
    items: await db.items.toArray(),
    photos: await db.photos.toArray(),
    preferences: await readMeta(db, 'preferences'),
  }))
}

export interface ExportOptions {
  backupId: string
  now: Date
  appVersion: string
}

export interface BuiltBackup {
  /** The exact file that is offered for sharing and saving. */
  file: File
  record: ExportRecord
}

function createDocument(
  snapshot: Snapshot,
  format: BackupFormat,
  counts: BackupDocument['counts'],
  options: ExportOptions,
): BackupDocument {
  return {
    kind: BACKUP_KIND,
    format,
    schemaVersion: SCHEMA_VERSION,
    appVersion: options.appVersion,
    backupId: options.backupId,
    exportedAt: options.now.toISOString(),
    snapshotRevision: snapshot.revision,
    includesPhotos: format === 'full',
    counts,
    data: { items: snapshot.items, photos: snapshot.photos, preferences: snapshot.preferences },
  }
}

function finish(document: BackupDocument, parts: BlobPart[], type: string, now: Date): BuiltBackup {
  const file = new File(parts, backupFileName(document.format, now), { type, lastModified: now.getTime() })
  return {
    file,
    record: {
      backupId: document.backupId,
      format: document.format,
      revision: document.snapshotRevision,
      exportedAt: document.exportedAt,
      fileName: file.name,
      byteSize: file.size,
      counts: document.counts,
      state: 'GENERATED',
      handedOver: false,
    },
  }
}

export function buildLightBackup(snapshot: Snapshot, options: ExportOptions): BuiltBackup {
  const counts = countRecords(snapshot.items, 0, referencedPhotoIds(snapshot.items).size)
  const document = createDocument(snapshot, 'light', counts, options)
  return finish(document, [JSON.stringify(document, null, 2)], 'application/json', options.now)
}

/**
 * Builds the complete archive, reading one image at a time so that a large wardrobe does not
 * have to fit into memory twice.
 */
export async function buildFullBackup(
  db: LacefolioDatabase,
  snapshot: Snapshot,
  options: ExportOptions,
  onProgress: (done: number, total: number) => void = () => {},
): Promise<BuiltBackup> {
  const parts: Blob[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) failure = error
    else parts.push(new Blob([chunk as Uint8Array<ArrayBuffer>]))
  })
  const files: ArchiveFile[] = []
  const add = async (path: string, bytes: Uint8Array<ArrayBuffer>, level: 0 | 6) => {
    files.push({ path, size: bytes.byteLength, sha256: await sha256Hex(bytes) })
    // Level 0 skips recompressing photos but keeps the widely supported "deflate" entry type.
    const entry = new ZipDeflate(path, { level })
    entry.mtime = options.now
    zip.add(entry)
    entry.push(bytes, true)
  }

  const included = new Set<string>()
  let done = 0
  for (const photo of snapshot.photos) {
    const stored = await db.photoFiles.get(photo.id)
    if (stored) {
      await add(imagePath(photo), new Uint8Array(stored.bytes), 0)
      included.add(photo.id)
    }
    done += 1
    onProgress(done, snapshot.photos.length)
  }

  const known = [...snapshot.photos.map((photo) => photo.id), ...referencedPhotoIds(snapshot.items)]
  const missingPhotos = [...new Set(known)].filter((id) => !included.has(id))
  if (missingPhotos.length > 0 && (await readMeta(db, 'ledger')).revision !== snapshot.revision) {
    // A photo vanished because the ledger was edited meanwhile, not because it was lost earlier.
    throw new BackupError('EXPORT_CHANGED', '生成期间账本有新的修改，请重新生成备份。')
  }

  const counts = countRecords(snapshot.items, included.size, missingPhotos.length)
  const document = createDocument(snapshot, 'full', counts, options)
  await add(DATA_PATH, strToU8(JSON.stringify(document, null, 2)) as Uint8Array<ArrayBuffer>, 6)

  const manifest: ArchiveManifest = {
    kind: ARCHIVE_KIND,
    schemaVersion: SCHEMA_VERSION,
    appVersion: options.appVersion,
    backupId: options.backupId,
    exportedAt: document.exportedAt,
    snapshotRevision: snapshot.revision,
    counts,
    files: [...files],
    missingPhotos,
  }
  await add(MANIFEST_PATH, strToU8(JSON.stringify(manifest, null, 2)) as Uint8Array<ArrayBuffer>, 6)
  zip.end()
  if (failure) throw failure
  return finish(document, parts, 'application/zip', options.now)
}

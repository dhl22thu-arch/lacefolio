import { fileStamp } from '@/domain/dates'
import type { Item, PhotoMeta, Timestamp } from '@/domain/types'
import type { BackupCounts, BackupFormat, Preferences } from '@/storage/meta'
import { UserFacingError } from '@/storage/errors'

/**
 * Backup file formats.
 *
 * Light (.json): one BackupDocument. Contains every record but no image bytes.
 * Full  (.zip):  manifest.json, data.json (a BackupDocument) and images/<photo id>.<ext>.
 *
 * Amounts are integers in minor units, exactly as they are stored.
 */

export const BACKUP_KIND = 'lacefolio-backup'
export const ARCHIVE_KIND = 'lacefolio-archive'

/**
 * Increase when the shape of `data` changes, and add a step to migrations.ts.
 * 2: records have a shop name, a shop link and a restock status.
 */
export const SCHEMA_VERSION = 2

export const MANIFEST_PATH = 'manifest.json'
export const DATA_PATH = 'data.json'
export const IMAGE_FOLDER = 'images/'

export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

export interface BackupData {
  items: Item[]
  /** Metadata of retained photos, so a later full restore can be matched by id. */
  photos: PhotoMeta[]
  preferences: Preferences
}

export interface BackupDocument {
  kind: typeof BACKUP_KIND
  format: BackupFormat
  schemaVersion: number
  appVersion: string
  backupId: string
  exportedAt: Timestamp
  snapshotRevision: number
  includesPhotos: boolean
  counts: BackupCounts
  data: BackupData
}

export interface ArchiveFile {
  path: string
  size: number
  sha256: string
}

export interface ArchiveManifest {
  kind: typeof ARCHIVE_KIND
  schemaVersion: number
  appVersion: string
  backupId: string
  exportedAt: Timestamp
  snapshotRevision: number
  counts: BackupCounts
  /** Every other file in the archive, with its size and checksum. */
  files: ArchiveFile[]
  /** Photos that records refer to but that no longer exist on the exporting device. */
  missingPhotos: string[]
}

/** Limits protect against damaged or hostile files; ordinary ledgers stay far below them. */
export const IMPORT_LIMITS = {
  jsonBytes: 32 * 1024 * 1024,
  archiveBytes: 600 * 1024 * 1024,
  expandedBytes: 800 * 1024 * 1024,
  imageBytes: 40 * 1024 * 1024,
  manifestBytes: 4 * 1024 * 1024,
  files: 5000,
  items: 10_000,
} as const

export type BackupErrorCode =
  | 'EMPTY_FILE'
  | 'TOO_LARGE'
  | 'NOT_JSON'
  | 'NOT_BACKUP'
  | 'NEWER_VERSION'
  | 'UNSUPPORTED_VERSION'
  | 'CORRUPT_ARCHIVE'
  | 'FORBIDDEN_PATH'
  | 'MISSING_FILE'
  | 'CHECKSUM'
  | 'INVALID_DATA'
  | 'LEDGER_CHANGED'
  | 'EXPORT_CHANGED'

export class BackupError extends UserFacingError {
  readonly code: BackupErrorCode

  constructor(code: BackupErrorCode, message: string) {
    super(message)
    this.name = 'BackupError'
    this.code = code
  }
}

/** Names carry only the app name, the format and the time, never anything about the contents. */
export function backupFileName(format: BackupFormat, exportedAt: Date, timeZone?: string): string {
  const stamp = fileStamp(exportedAt, timeZone)
  return format === 'full' ? `Lacefolio_Full_${stamp}.zip` : `Lacefolio_${stamp}.json`
}

export function imagePath(photo: Pick<PhotoMeta, 'id' | 'type'>): string {
  return `${IMAGE_FOLDER}${photo.id}.${IMAGE_EXTENSIONS[photo.type] ?? 'jpg'}`
}

/** Distinct photos that records refer to, whether or not they still exist on this device. */
export function referencedPhotoIds(items: Item[]): Set<string> {
  return new Set(items.flatMap((item) => item.photoIds))
}

export function countRecords(items: Item[], photos: number, photosMissing: number): BackupCounts {
  const count = (lifecycle: Item['lifecycle']) => items.filter((item) => item.lifecycle === lifecycle).length
  return {
    items: items.length,
    wishes: count('WISHLIST'),
    plans: count('PLANNED'),
    owned: count('OWNED'),
    cancelled: count('CANCELLED'),
    entries: items.reduce((total, item) => total + item.ledger.length, 0),
    photos,
    photosMissing,
  }
}

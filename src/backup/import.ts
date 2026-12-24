import { strFromU8, unzipSync, type UnzipFileInfo } from 'fflate'
import { sha256Hex } from '@/shared/bytes'
import {
  ARCHIVE_KIND,
  BACKUP_KIND,
  BackupError,
  countRecords,
  DATA_PATH,
  IMAGE_FOLDER,
  imagePath,
  IMPORT_LIMITS,
  MANIFEST_PATH,
  referencedPhotoIds,
  type ArchiveManifest,
  type BackupDocument,
} from './format'
import { migrate } from './migrations'
import { assertPhotoReferences, readDocument, readManifest, readSchemaVersion } from './validate'

type Bytes = Uint8Array<ArrayBuffer>

/** A completely validated backup that has not touched the live ledger yet. */
export interface ParsedBackup {
  document: BackupDocument
  /** Verified image bytes by photo id; empty for the light format. */
  images: Map<string, Bytes>
}

/** Reads and validates a backup file. Any problem throws a BackupError with a specific message. */
export async function parseBackupFile(file: Blob): Promise<ParsedBackup> {
  if (file.size === 0) throw new BackupError('EMPTY_FILE', '文件是空的，请重新选择备份文件。')
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  // The content decides, not the name: mail apps and downloads sometimes rename attachments.
  const isZip = head[0] === 0x50 && head[1] === 0x4b
  const limit = isZip ? IMPORT_LIMITS.archiveBytes : IMPORT_LIMITS.jsonBytes
  if (file.size > limit) throw new BackupError('TOO_LARGE', '文件超过可恢复的大小上限。')

  const bytes = new Uint8Array(await file.arrayBuffer())
  if (isZip) return parseArchive(bytes)
  return { document: withoutPhotos(parseDocument(bytes, '文件')), images: new Map() }
}

/**
 * Files may unpack an archive when it is tapped. The data.json inside is still a complete ledger,
 * so it is accepted like a light backup instead of turning the user away.
 */
function withoutPhotos(document: BackupDocument): BackupDocument {
  const { items } = document.data
  const counts = countRecords(items, 0, referencedPhotoIds(items).size)
  return { ...document, format: 'light', includesPhotos: false, counts }
}

function parseJson(bytes: Bytes, name: string): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    throw new BackupError('NOT_JSON', `${name}无法读取，可能不是备份文件或下载不完整。`)
  }
}

function parseDocument(bytes: Bytes, name: string): BackupDocument {
  const raw = parseJson(bytes, name)
  const version = readSchemaVersion(raw, BACKUP_KIND)
  return readDocument(migrate(raw as Record<string, unknown>, version))
}

// ---------------------------------------------------------------------------
// Archives

function isAllowedPath(path: string): boolean {
  if (path === MANIFEST_PATH || path === DATA_PATH || path === IMAGE_FOLDER) return true
  return /^images\/[A-Za-z0-9][A-Za-z0-9_-]{0,63}\.(?:jpg|png|webp)$/.test(path)
}

function sizeLimit(path: string): number {
  if (path === MANIFEST_PATH) return IMPORT_LIMITS.manifestBytes
  return path === DATA_PATH ? IMPORT_LIMITS.jsonBytes : IMPORT_LIMITS.imageBytes
}

/** Checks names, counts and declared sizes before a single byte is decompressed. */
function createEntryGuard(): (entry: UnzipFileInfo) => boolean {
  const seen = new Set<string>()
  let expanded = 0
  return ({ name, originalSize }) => {
    if (!isAllowedPath(name)) throw new BackupError('FORBIDDEN_PATH', '压缩包中含有不属于备份的文件或路径，已拒绝读取。')
    if (seen.has(name)) throw new BackupError('CORRUPT_ARCHIVE', '压缩包中有重名文件，已拒绝读取。')
    seen.add(name)
    expanded += originalSize
    if (
      seen.size > IMPORT_LIMITS.files ||
      originalSize > sizeLimit(name) ||
      expanded > IMPORT_LIMITS.expandedBytes
    ) {
      throw new BackupError('TOO_LARGE', '压缩包展开后超过安全上限，已拒绝读取。')
    }
    return name !== IMAGE_FOLDER
  }
}

function unzip(bytes: Bytes): Map<string, Bytes> {
  try {
    return new Map(Object.entries(unzipSync(bytes, { filter: createEntryGuard() })) as [string, Bytes][])
  } catch (error) {
    if (error instanceof BackupError) throw error
    throw new BackupError('CORRUPT_ARCHIVE', '压缩包已损坏或下载不完整，请重新下载附件后再试。')
  }
}

function requireFile(files: Map<string, Bytes>, path: string): Bytes {
  const bytes = files.get(path)
  if (!bytes) throw new BackupError('MISSING_FILE', `压缩包缺少 ${path}，可能不是完整备份。`)
  return bytes
}

async function parseArchive(archive: Bytes): Promise<ParsedBackup> {
  const files = unzip(archive)
  const rawManifest = parseJson(requireFile(files, MANIFEST_PATH), '备份清单')
  readSchemaVersion(rawManifest, ARCHIVE_KIND)
  const manifest = readManifest(rawManifest)
  await verifyInventory(files, manifest)

  const document = parseDocument(requireFile(files, DATA_PATH), '备份数据')
  if (
    document.format !== 'full' ||
    document.backupId !== manifest.backupId ||
    document.snapshotRevision !== manifest.snapshotRevision
  ) {
    throw new BackupError('INVALID_DATA', '备份清单与数据不属于同一份备份。')
  }
  return { document, images: collectImages(files, document, manifest) }
}

/** Every file must be listed, present, complete and unchanged. */
async function verifyInventory(files: Map<string, Bytes>, manifest: ArchiveManifest): Promise<void> {
  const listed = new Set(manifest.files.map((file) => file.path))
  for (const path of files.keys()) {
    if (path !== MANIFEST_PATH && !listed.has(path)) {
      throw new BackupError('FORBIDDEN_PATH', '压缩包中有清单以外的文件，已拒绝读取。')
    }
  }
  for (const { path, size, sha256 } of manifest.files) {
    const bytes = requireFile(files, path)
    if (bytes.byteLength !== size || (await sha256Hex(bytes)) !== sha256) {
      throw new BackupError('CHECKSUM', '有文件未通过完整性校验，备份可能在传输中损坏。')
    }
  }
}

function collectImages(
  files: Map<string, Bytes>,
  document: BackupDocument,
  manifest: ArchiveManifest,
): Map<string, Bytes> {
  const images = new Map<string, Bytes>()
  const missing = new Set(manifest.missingPhotos)
  for (const photo of document.data.photos) {
    if (missing.has(photo.id)) continue
    const bytes = requireFile(files, imagePath(photo))
    if (bytes.byteLength !== photo.byteSize || !matchesImageType(bytes, photo.type)) {
      throw new BackupError('INVALID_DATA', '备份中的照片格式与清单不一致。')
    }
    images.set(photo.id, bytes)
  }
  const imageCount = [...files.keys()].filter((path) => path.startsWith(IMAGE_FOLDER)).length
  if (imageCount !== images.size || document.counts.photos !== images.size) {
    throw new BackupError('INVALID_DATA', '备份中的照片数量与清单不一致。')
  }
  assertPhotoReferences(document, manifest.missingPhotos)
  return images
}

/** Compares the first bytes with the declared type, so nothing else can pose as a photo. */
export function matchesImageType(bytes: Uint8Array, type: string): boolean {
  const startsWith = (...signature: number[]) => signature.every((byte, index) => bytes[index] === byte)
  switch (type) {
    case 'image/jpeg':
      return startsWith(0xff, 0xd8, 0xff)
    case 'image/png':
      return startsWith(0x89, 0x50, 0x4e, 0x47)
    case 'image/webp':
      return startsWith(0x52, 0x49, 0x46, 0x46) && strFromU8(bytes.subarray(8, 12)) === 'WEBP'
    default:
      return false
  }
}

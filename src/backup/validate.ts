import { isValidLocalDate, isValidTimeZone } from '@/domain/dates'
import { DomainError } from '@/domain/errors'
import { assertItemInvariants, isValidId, LIMITS } from '@/domain/item'
import { safeHttpUrl, toShopUrl } from '@/domain/links'
import { isValidAmount } from '@/domain/money'
import { PLAN_SORTS } from '@/domain/selectors'
import {
  CURRENCIES,
  ENTRY_TYPES,
  FEE_KINDS,
  FEE_MODES,
  LIFECYCLES,
  RESTOCK_STATUSES,
  SALE_TYPES,
  type Fee,
  type Item,
  type LedgerEntry,
  type PaymentTarget,
  type PhotoMeta,
} from '@/domain/types'
import { DEFAULT_PREFERENCES, type BackupCounts, type Preferences } from '@/storage/meta'
import {
  ARCHIVE_KIND,
  BACKUP_KIND,
  BackupError,
  countRecords,
  IMAGE_EXTENSIONS,
  IMPORT_LIMITS,
  referencedPhotoIds,
  SCHEMA_VERSION,
  type ArchiveFile,
  type ArchiveManifest,
  type BackupDocument,
} from './format'

/**
 * Turns untrusted JSON into typed backup data. Only known fields are copied, every value is
 * checked, and the first problem is reported with the record and field it belongs to.
 */

export type Raw = Record<string, unknown>

function invalid(where: string, what: string): never {
  throw new BackupError('INVALID_DATA', `备份数据有误：${where}的${what}无效。`)
}

export function isRaw(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Removes control and text-direction characters, which have no use in a record and could make
 * one text look like another. Vue escapes markup on output, so nothing else is needed.
 */
function cleanText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, '')
}

/** Reads typed fields of one object and names the object in every error. */
class FieldReader {
  constructor(
    private readonly source: Raw,
    readonly where: string,
  ) {}

  static from(value: unknown, where: string): FieldReader {
    if (!isRaw(value)) throw new BackupError('INVALID_DATA', `备份数据有误：${where}不完整。`)
    return new FieldReader(value, where)
  }

  fail(label: string): never {
    return invalid(this.where, label)
  }

  text(key: string, label: string, limit: number): string {
    const value = this.source[key]
    return typeof value === 'string' && value.length <= limit ? cleanText(value) : this.fail(label)
  }

  optionalText(key: string, label: string, limit: number): string | null {
    return this.source[key] === null ? null : this.text(key, label, limit).trim() || null
  }

  id(key: string, label = '编号'): string {
    const value = this.source[key]
    return isValidId(value) ? value : this.fail(label)
  }

  optionalId(key: string, label: string): string | null {
    return this.source[key] === null ? null : this.id(key, label)
  }

  flag(key: string, label: string): boolean {
    const value = this.source[key]
    return typeof value === 'boolean' ? value : this.fail(label)
  }

  oneOf<T extends string>(key: string, label: string, allowed: readonly T[]): T {
    const value = this.source[key]
    return allowed.includes(value as T) ? (value as T) : this.fail(label)
  }

  optionalOneOf<T extends string>(key: string, label: string, allowed: readonly T[]): T | null {
    return this.source[key] === null ? null : this.oneOf(key, label, allowed)
  }

  amount(key: string, label: string): number {
    const value = this.source[key]
    return isValidAmount(value) ? value : this.fail(label)
  }

  optionalAmount(key: string, label: string): number | null {
    return this.source[key] === null ? null : this.amount(key, label)
  }

  count(key: string, label: string): number {
    const value = this.source[key]
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : this.fail(label)
  }

  date(key: string, label: string): string {
    const value = this.source[key]
    return isValidLocalDate(value) ? value : this.fail(label)
  }

  optionalDate(key: string, label: string): string | null {
    return this.source[key] === null ? null : this.date(key, label)
  }

  timestamp(key: string, label: string): string {
    const value = this.source[key]
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value)) {
      return this.fail(label)
    }
    const instant = new Date(value)
    return Number.isNaN(instant.getTime()) ? this.fail(label) : instant.toISOString()
  }

  optionalTimestamp(key: string, label: string): string | null {
    return this.source[key] === null ? null : this.timestamp(key, label)
  }

  timeZone(key: string, label: string): string {
    const value = this.source[key]
    return isValidTimeZone(value) ? value : this.fail(label)
  }

  checksum(key: string, label: string): string {
    const value = this.source[key]
    return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : this.fail(label)
  }

  list(key: string, label: string, limit: number): unknown[] {
    const value = this.source[key]
    return Array.isArray(value) && value.length <= limit ? value : this.fail(label)
  }

  nested(key: string, where: string): FieldReader {
    return FieldReader.from(this.source[key], where)
  }
}

function readFee(value: unknown, where: string): Fee {
  const reader = FieldReader.from(value, `${where}的费用`)
  return {
    id: reader.id('id'),
    kind: reader.oneOf('kind', '类型', FEE_KINDS),
    label: reader.text('label', '名称', LIMITS.shortText),
    mode: reader.oneOf('mode', '支付方式', FEE_MODES),
    amount: reader.optionalAmount('amount', '金额'),
  }
}

function readTarget(reader: FieldReader): PaymentTarget {
  const target = reader.nested('target', `${reader.where}的付款项目`)
  const kind = target.oneOf('kind', '类型', ['DEPOSIT', 'BALANCE', 'FEE'] as const)
  return kind === 'FEE' ? { kind, feeId: target.id('feeId') } : { kind }
}

function readEntry(value: unknown, where: string): LedgerEntry {
  const reader = FieldReader.from(value, `${where}的付款流水`)
  return {
    id: reader.id('id'),
    operationId: reader.id('operationId', '操作编号'),
    target: readTarget(reader),
    type: reader.oneOf('type', '类型', ENTRY_TYPES),
    amount: reader.amount('amount', '金额'),
    date: reader.date('date', '日期'),
    originalPaymentId: reader.optionalId('originalPaymentId', '原付款编号'),
    replacesId: reader.optionalId('replacesId', '更正来源'),
    reallocation: reader.flag('reallocation', '转移标记'),
    note: reader.text('note', '备注', LIMITS.entryNote),
    createdAt: reader.timestamp('createdAt', '创建时间'),
    voidedAt: reader.optionalTimestamp('voidedAt', '作废时间'),
  }
}

function readItem(value: unknown, index: number): Item {
  const position = `第 ${index + 1} 条记录`
  const reader = FieldReader.from(value, position)
  const release = reader.nested('release', `${position}的发售信息`)
  const url = reader.text('url', '来源链接', LIMITS.url)
  // Rendering would block other protocols anyway, but the app never writes them, so refuse them here.
  if (url !== '' && safeHttpUrl(url) === null) reader.fail('来源链接')
  const shopLink = reader.optionalText('shopUrl', '店家链接', LIMITS.url)

  const texts = (key: string, label: string, limit: number, length: number) =>
    reader
      .list(key, label, limit)
      .map((entry) => (typeof entry === 'string' && entry.length <= length ? cleanText(entry) : reader.fail(label)))

  const item: Item = {
    id: reader.id('id'),
    lifecycle: reader.oneOf('lifecycle', '状态', LIFECYCLES),
    hasPaymentPlan: reader.flag('hasPaymentPlan', '付款计划标记'),
    name: reader.text('name', '裙名', LIMITS.name),
    brand: reader.text('brand', '品牌', LIMITS.shortText),
    style: reader.text('style', '款式', LIMITS.shortText),
    color: reader.text('color', '颜色', LIMITS.shortText),
    size: reader.text('size', '尺码', LIMITS.shortText),
    tags: texts('tags', '标签', LIMITS.tags, LIMITS.tag),
    photoIds: texts('photoIds', '照片编号', LIMITS.photos, 64),
    currency: reader.oneOf('currency', '币种', CURRENCIES),
    price: reader.optionalAmount('price', '商品总价'),
    deposit: reader.optionalAmount('deposit', '定金'),
    fees: reader.list('fees', '费用', LIMITS.fees).map((fee) => readFee(fee, position)),
    ledger: reader.list('ledger', '付款流水', LIMITS.entries).map((entry) => readEntry(entry, position)),
    deadline: reader.optionalDate('deadline', '尾款截止日'),
    timeZone: reader.timeZone('timeZone', '时区'),
    referencePrice: reader.optionalAmount('referencePrice', '参考价'),
    release: {
      saleType: release.optionalOneOf('saleType', '发售方式', SALE_TYPES),
      releaseDate: release.optionalDate('releaseDate', '发售日'),
    },
    channel: reader.text('channel', '购买渠道', LIMITS.shortText),
    url,
    shopName: reader.optionalText('shopName', '店家名称', LIMITS.shortText),
    shopUrl: shopLink === null ? null : (toShopUrl(shopLink) ?? reader.fail('店家链接')),
    restockStatus: reader.oneOf('restockStatus', '再贩计划', RESTOCK_STATUSES),
    notes: reader.text('notes', '备注', LIMITS.notes),
    receivedDate: reader.optionalDate('receivedDate', '收货日期'),
    cancelledDate: reader.optionalDate('cancelledDate', '取消日期'),
    createdAt: reader.timestamp('createdAt', '创建时间'),
    updatedAt: reader.timestamp('updatedAt', '修改时间'),
    revision: reader.count('revision', '修订号'),
    createdRevision: reader.count('createdRevision', '修订号'),
  }

  try {
    assertItemInvariants(item)
  } catch (error) {
    if (!(error instanceof DomainError)) throw error
    throw new BackupError('INVALID_DATA', `备份数据有误：${position}“${item.name.slice(0, 20)}”，${error.message}。`)
  }
  return item
}

function readPhoto(value: unknown, index: number): PhotoMeta {
  const reader = FieldReader.from(value, `第 ${index + 1} 张照片`)
  return {
    id: reader.id('id'),
    type: reader.oneOf('type', '格式', Object.keys(IMAGE_EXTENSIONS)),
    width: reader.count('width', '宽度'),
    height: reader.count('height', '高度'),
    byteSize: reader.count('byteSize', '大小'),
    sha256: reader.checksum('sha256', '校验值'),
    createdAt: reader.timestamp('createdAt', '创建时间'),
    revision: reader.count('revision', '修订号'),
  }
}

/** Preferences are optional extras: a damaged one falls back instead of blocking a restore. */
function readPreferences(value: unknown): Preferences {
  const source = isRaw(value) ? value : {}
  const pick = <T extends string>(key: keyof Preferences, allowed: readonly T[], fallback: T): T =>
    allowed.includes(source[key] as T) ? (source[key] as T) : fallback
  return {
    theme: pick('theme', ['system', 'light', 'dark'] as const, DEFAULT_PREFERENCES.theme),
    defaultCurrency: pick('defaultCurrency', CURRENCIES, DEFAULT_PREFERENCES.defaultCurrency),
    planSort: pick('planSort', PLAN_SORTS, DEFAULT_PREFERENCES.planSort),
    planView: pick('planView', ['LIST', 'TIMELINE'] as const, DEFAULT_PREFERENCES.planView),
  }
}

function assertUnique(ids: string[], label: string): void {
  if (new Set(ids).size !== ids.length) {
    throw new BackupError('INVALID_DATA', `备份数据有误：存在重复的${label}编号。`)
  }
}

/** Rejects files that are not ours or that need a newer app, before looking at any content. */
export function readSchemaVersion(raw: unknown, kind: string): number {
  if (!isRaw(raw) || raw.kind !== kind) {
    throw new BackupError('NOT_BACKUP', '这不是蕾丝手账的备份文件，请选择 Lacefolio 开头的 .json 或 .zip 文件。')
  }
  const version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    throw new BackupError('UNSUPPORTED_VERSION', '无法识别备份的数据版本。')
  }
  if (version > SCHEMA_VERSION) {
    throw new BackupError('NEWER_VERSION', '这份备份来自更新版本的蕾丝手账，请先更新应用再恢复。')
  }
  return version
}

/** Validates a document that already has the current schema version. */
export function readDocument(raw: unknown): BackupDocument {
  const reader = FieldReader.from(raw, '备份文件')
  const data = reader.nested('data', '备份内容')
  const format = reader.oneOf('format', '备份类型', ['light', 'full'] as const)

  const items = data.list('items', '记录列表', IMPORT_LIMITS.items).map(readItem)
  const photos = data.list('photos', '照片清单', IMPORT_LIMITS.files).map(readPhoto)
  assertUnique(items.map((item) => item.id), '记录')
  assertUnique(photos.map((photo) => photo.id), '照片')
  assertUnique(items.flatMap((item) => item.ledger.map((entry) => entry.id)), '付款流水')

  const declared = readCounts(reader.nested('counts', '备份统计'))
  const actual = countRecords(items, declared.photos, declared.photosMissing)
  for (const key of Object.keys(actual) as (keyof BackupCounts)[]) {
    // A difference means the file was cut short or edited by hand.
    if (declared[key] !== actual[key]) throw new BackupError('INVALID_DATA', '备份统计与实际内容不一致，文件可能不完整。')
  }

  return {
    kind: BACKUP_KIND,
    format,
    schemaVersion: SCHEMA_VERSION,
    appVersion: reader.text('appVersion', '应用版本', 40),
    backupId: reader.id('backupId', '备份编号'),
    exportedAt: reader.timestamp('exportedAt', '备份时间'),
    snapshotRevision: reader.count('snapshotRevision', '修订号'),
    includesPhotos: format === 'full',
    counts: actual,
    data: { items, photos, preferences: readPreferences((raw as { data: Raw }).data.preferences) },
  }
}

function readCounts(reader: FieldReader): BackupCounts {
  const read = (key: keyof BackupCounts) => reader.count(key, '数量')
  return {
    items: read('items'),
    wishes: read('wishes'),
    plans: read('plans'),
    owned: read('owned'),
    cancelled: read('cancelled'),
    entries: read('entries'),
    photos: read('photos'),
    photosMissing: read('photosMissing'),
  }
}

export function readManifest(raw: unknown): ArchiveManifest {
  const reader = FieldReader.from(raw, '备份清单')
  const files = reader.list('files', '文件列表', IMPORT_LIMITS.files).map((value, index): ArchiveFile => {
    const file = FieldReader.from(value, `备份清单第 ${index + 1} 项`)
    return {
      path: file.text('path', '路径', 200),
      size: file.count('size', '大小'),
      sha256: file.checksum('sha256', '校验值'),
    }
  })
  assertUnique(files.map((file) => file.path), '文件')
  const missingPhotos = reader
    .list('missingPhotos', '缺失照片列表', IMPORT_LIMITS.files)
    .map((id) => (isValidId(id) ? id : reader.fail('缺失照片列表')))
  return {
    kind: ARCHIVE_KIND,
    schemaVersion: SCHEMA_VERSION,
    appVersion: reader.text('appVersion', '应用版本', 40),
    backupId: reader.id('backupId', '备份编号'),
    exportedAt: reader.timestamp('exportedAt', '备份时间'),
    snapshotRevision: reader.count('snapshotRevision', '修订号'),
    counts: readCounts(reader.nested('counts', '备份清单统计')),
    files,
    missingPhotos,
  }
}

/** Referenced photos have to be either listed in the document or declared as missing. */
export function assertPhotoReferences(document: BackupDocument, missingPhotos: string[]): void {
  const known = new Set([...document.data.photos.map((photo) => photo.id), ...missingPhotos])
  for (const id of referencedPhotoIds(document.data.items)) {
    if (!known.has(id)) throw new BackupError('MISSING_FILE', '备份中有记录引用了清单以外的照片，文件可能不完整。')
  }
}

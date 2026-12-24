import { strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildFullBackup, buildLightBackup, readSnapshot } from '@/backup/export'
import { backupFileName, type ArchiveManifest, type BackupDocument } from '@/backup/format'
import { parseBackupFile } from '@/backup/import'
import { migrate } from '@/backup/migrations'
import { commitRestore, previewRestore } from '@/backup/restore'
import { cancelOrder, confirmReceipt } from '@/domain/item'
import { reallocateExcess, recordRefund, voidEntry } from '@/domain/ledger'
import { buildView, computeMetrics, wardrobeSummary } from '@/domain/selectors'
import { BALANCE_TARGET, DEPOSIT_TARGET, feeTarget, type Item } from '@/domain/types'
import { sha256Hex } from '@/shared/bytes'
import type { LacefolioDatabase } from '@/storage/db'
import { listUnreferencedPhotos } from '@/storage/ledgerRepository'
import { readMeta, writeMeta } from '@/storage/meta'
import { addItem, change, dump, makePhoto, openDevice } from '../support/device'
import { context, makeFee, makeItem, NOW, pay, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

const now = new Date('2026-12-23T12:30:00Z')
const options = { backupId: 'backup-1', now, appVersion: '1.0.0' }

/** A ledger that exercises every kind of fact the format has to carry. */
async function fillDevice(db: LacefolioDatabase) {
  const [shared, second] = [await makePhoto(1), await makePhoto(2, 200_000)]
  const fee = makeFee('SEPARATE', yuan(30), { label: '国际运费' })

  let settled = payBalance(payDeposit(makeItem({ name: '退过款的裙子' }), yuan(300)), yuan(700))
  const payment = settled.ledger.at(-1)!
  settled = recordRefund(
    settled,
    { originalPaymentId: payment.id, amount: yuan(100), date: TODAY, note: '瑕疵补偿', outcome: 'REDUCE' },
    context(),
  )
  let overpaid = payDeposit(makeItem({ name: '多付过的裙子', fees: [fee, makeFee('BUNDLED', null)] }), yuan(320))
  overpaid = pay(overpaid, feeTarget(fee.id), yuan(30))
  overpaid = voidEntry(overpaid, overpaid.ledger.at(-1)!.id, NOW)

  const items: Item[] = [
    { ...settled, photoIds: [shared.meta.id], deadline: '2026-12-31', tags: ['甜系', 'OP'], notes: '第一行\n第二行 "引号"' },
    overpaid,
    confirmReceipt(payDeposit(makeItem({ name: '已收货', photoIds: [shared.meta.id, second.meta.id] }), yuan(300)), TODAY),
    cancelOrder(payDeposit(makeItem({ name: '取消了' }), yuan(300)), TODAY),
    makeItem({
      name: '价格未知',
      price: null,
      currency: 'JPY',
      deposit: 5_000,
      timeZone: 'Asia/Tokyo',
      deadline: '2027-01-10',
    }),
    makeItem({
      name: '心愿',
      lifecycle: 'WISHLIST',
      hasPaymentPlan: false,
      price: null,
      deposit: null,
      referencePrice: yuan(1280.5),
      release: { saleType: 'PREORDER', releaseDate: '2027-03-01' },
      url: 'https://example.com/wish',
      shopName: '雾月洋装 "上海店"',
      shopUrl: 'https://m.tb.cn/h.5AbCdEf?tk=1',
      restockStatus: 'PLANNED',
    }),
  ]
  for (const [index, item] of items.entries()) {
    await addItem(db, item, index === 0 ? [shared] : index === 2 ? [second] : [])
  }
  await writeMeta(db, 'preferences', { theme: 'dark', defaultCurrency: 'JPY', planSort: 'BRAND', planView: 'TIMELINE' })
  await writeMeta(db, 'backupEmail', 'someone@example.com')
  return { shared, second }
}

/** Facts only: revisions are bookkeeping of the device and are renumbered by a restore. */
const facts = (items: Item[]) =>
  items.map(({ revision, createdRevision, ...rest }) => rest).sort((a, b) => a.id.localeCompare(b.id))

async function restoreInto(db: LacefolioDatabase, file: Blob, at = NOW) {
  const backup = await parseBackupFile(file)
  const preview = previewRestore(backup, await readSnapshot(db))
  await commitRestore(db, backup, { expectedRevision: preview.localRevision, now: at })
  return { backup, preview }
}

const totals = async (db: LacefolioDatabase) => {
  const views = (await db.items.toArray()).map((item) => buildView(item, now))
  const metrics = computeMetrics(views)
  return {
    month: metrics.MONTH_DUE.totals,
    overdue: metrics.OVERDUE.totals,
    deposits: metrics.DEPOSIT_PAID.totals,
    balances: metrics.BALANCE_PAID.totals,
    wardrobe: wardrobeSummary(views),
  }
}

describe('file names', () => {
  it('carry time and format, never content', () => {
    expect(backupFileName('light', now, 'Asia/Shanghai')).toBe('Lacefolio_2026-12-23_2030.json')
    expect(backupFileName('full', now, 'Asia/Shanghai')).toBe('Lacefolio_Full_2026-12-23_2030.zip')
  })
})

describe('acceptance 14: light backup', () => {
  it('reproduces all financial data on an empty device without claiming photos', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await fillDevice(source)
    const { file, record } = buildLightBackup(await readSnapshot(source), options)
    expect(file.type).toBe('application/json')
    expect(record).toMatchObject({
      format: 'light',
      state: 'GENERATED',
      handedOver: false,
      byteSize: file.size,
      counts: { items: 6, wishes: 1, plans: 3, owned: 1, cancelled: 1, photos: 0, photosMissing: 2 },
    })

    const { preview, backup } = await restoreInto(target, file)
    expect(backup.document.includesPhotos).toBe(false)
    expect(preview.photos).toEqual({ referenced: 2, included: 0, local: 0, missing: 2 })
    expect(facts(await target.items.toArray())).toEqual(facts(await source.items.toArray()))
    expect(await totals(target)).toEqual(await totals(source))
    expect(await target.photos.count()).toBe(0)
    expect(await readMeta(target, 'preferences')).toEqual(await readMeta(source, 'preferences'))
  })

  it('contains neither image bytes nor the mailbox address', async () => {
    const db = openDevice()
    const { shared } = await fillDevice(db)
    const text = await buildLightBackup(await readSnapshot(db), options).file.text()
    expect(text).not.toContain('someone@example.com')
    expect(text).not.toContain('bytes')
    // The reference itself stays, so a later full restore can be matched by id.
    expect(text).toContain(shared.meta.id)
  })

  it('keeps matching local photos and never discards unused ones', async () => {
    const db = openDevice()
    const { second } = await fillDevice(db)
    const { file } = buildLightBackup(await readSnapshot(db), options)
    const extra = await makePhoto(9)
    await addItem(db, makeItem({ name: '备份之后添加', photoIds: [extra.meta.id] }), [extra])

    const { preview } = await restoreInto(db, file)
    expect(preview.photos).toEqual({ referenced: 2, included: 0, local: 2, missing: 0 })
    expect(preview.local).toMatchObject({ items: 7, onlyHere: 1, unusedPhotos: 1 })
    expect(await db.photos.count()).toBe(3)
    expect((await db.photoFiles.get(second.meta.id))?.bytes.byteLength).toBe(200_000)
    expect((await listUnreferencedPhotos(db)).map((photo) => photo.id)).toEqual([extra.meta.id])
  })
})

describe('acceptance 15: full backup', () => {
  it('restores every photo and the complete ledger', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await fillDevice(source)
    const progress: number[] = []
    const { file, record } = await buildFullBackup(source, await readSnapshot(source), options, (done) => progress.push(done))
    expect(progress).toEqual([1, 2])
    expect(record.counts).toMatchObject({ items: 6, photos: 2, photosMissing: 0 })
    expect(record.byteSize).toBe(file.size)

    const { preview } = await restoreInto(target, file)
    expect(preview.photos).toEqual({ referenced: 2, included: 2, local: 0, missing: 0 })
    const [before, after] = [await dump(source), await dump(target)]
    expect(facts(after.items)).toEqual(facts(before.items))
    expect(after.photoFiles).toEqual(before.photoFiles)
    expect(after.photos.map(({ revision, ...rest }) => rest)).toEqual(before.photos.map(({ revision, ...rest }) => rest))
    expect(await totals(target)).toEqual(await totals(source))
  })

  it('does not double anything when the same file is imported twice', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await fillDevice(source)
    const { file } = await buildFullBackup(source, await readSnapshot(source), options)
    await restoreInto(target, file)
    const once = { facts: facts(await target.items.toArray()), totals: await totals(target) }
    await restoreInto(target, file)
    expect({ facts: facts(await target.items.toArray()), totals: await totals(target) }).toEqual(once)
    expect(await target.photos.count()).toBe(2)
  })

  it('has a standard structure with an inventory of every file', async () => {
    const db = openDevice()
    const { shared, second } = await fillDevice(db)
    const { file } = await buildFullBackup(db, await readSnapshot(db), options)
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()))
    const images = [`images/${shared.meta.id}.jpg`, `images/${second.meta.id}.jpg`]
    expect(Object.keys(files).sort()).toEqual(['data.json', ...images, 'manifest.json'].sort())
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json'])) as ArchiveManifest
    expect(manifest.files.map((entry) => entry.path).sort()).toEqual(['data.json', ...images].sort())
    for (const entry of manifest.files) {
      const bytes = files[entry.path] as Uint8Array<ArrayBuffer>
      expect(entry.size).toBe(bytes.byteLength)
      expect(entry.sha256).toBe(await sha256Hex(bytes))
    }
  })

  it('states missing images instead of dropping them silently', async () => {
    const [db, target] = [openDevice(), openDevice()]
    const { shared } = await fillDevice(db)
    await db.photoFiles.delete(shared.meta.id)
    const { file, record } = await buildFullBackup(db, await readSnapshot(db), options)
    expect(record.counts).toMatchObject({ photos: 1, photosMissing: 1 })
    const { preview } = await restoreInto(target, file)
    expect(preview.photos).toEqual({ referenced: 2, included: 1, local: 0, missing: 1 })
  })

  it('accepts the data file on its own after the archive was unpacked', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await fillDevice(source)
    const { file } = await buildFullBackup(source, await readSnapshot(source), options)
    const data = unzipSync(new Uint8Array(await file.arrayBuffer()))['data.json'] as Uint8Array<ArrayBuffer>
    const { backup, preview } = await restoreInto(target, new Blob([data]))
    expect(backup.document).toMatchObject({ format: 'light', includesPhotos: false, counts: { photos: 0 } })
    expect(preview.photos.missing).toBe(2)
    expect(facts(await target.items.toArray())).toEqual(facts(await source.items.toArray()))
  })
})

describe('restore preview', () => {
  it('shows amounts per currency and warns about newer local records', async () => {
    const db = openDevice()
    await fillDevice(db)
    const { file } = buildLightBackup(await readSnapshot(db), options)
    const item = (await db.items.toArray()).find((entry) => entry.name === '价格未知')!
    await change(db, item, (current) => ({ ...current, price: 40_000 }), { now: '2026-12-24T00:00:00.000Z' })

    const preview = previewRestore(await parseBackupFile(file), await readSnapshot(db))
    // 300+700-100, 320, 300 and 300 were paid; the voided fee payment does not count.
    expect(preview.netPaid).toEqual({ CNY: yuan(900 + 320 + 300 + 300) })
    expect(preview.outstanding).toEqual({ CNY: yuan(30 + 700), JPY: 5_000 })
    expect(preview.unconfirmed).toBe(2)
    expect(preview.local).toMatchObject({ items: 6, newer: 1, onlyHere: 0 })
  })

  it('refuses to commit when the ledger changed after the preview', async () => {
    const db = openDevice()
    await fillDevice(db)
    const backup = await parseBackupFile(buildLightBackup(await readSnapshot(db), options).file)
    const { localRevision } = previewRestore(backup, await readSnapshot(db))
    await addItem(db, makeItem({ name: '预览之后添加' }))
    const before = await dump(db)
    await expect(commitRestore(db, backup, { expectedRevision: localRevision, now: NOW })).rejects.toMatchObject({
      code: 'LEDGER_CHANGED',
    })
    expect(await dump(db)).toEqual(before)
  })
})

describe('acceptance 18: rejected files never touch the ledger', () => {
  async function lightDocument(): Promise<BackupDocument> {
    const db = openDevice()
    await fillDevice(db)
    return JSON.parse(await buildLightBackup(await readSnapshot(db), options).file.text()) as BackupDocument
  }

  const asFile = (value: unknown) => new Blob([typeof value === 'string' ? value : JSON.stringify(value)])
  const code = async (file: Blob) => {
    try {
      await parseBackupFile(file)
      return 'accepted'
    } catch (error) {
      expect((error as Error).message).toMatch(/^[\u4e00-\u9fff].*。$/)
      return (error as { code?: string }).code
    }
  }

  it('recognises files that are not backups', async () => {
    expect(await code(new Blob([]))).toBe('EMPTY_FILE')
    expect(await code(asFile('这只是文字'))).toBe('NOT_JSON')
    expect(await code(new Blob([new Uint8Array([0xff, 0xfe, 0x00, 0x01])]))).toBe('NOT_JSON')
    expect(await code(asFile([]))).toBe('NOT_BACKUP')
    expect(await code(asFile({ hello: 'world' }))).toBe('NOT_BACKUP')
    const document = await lightDocument()
    expect(await code(asFile({ ...document, schemaVersion: 99 }))).toBe('NEWER_VERSION')
    expect(await code(asFile({ ...document, schemaVersion: 0 }))).toBe('UNSUPPORTED_VERSION')
    expect(await code(asFile(JSON.stringify(document).slice(0, -200)))).toBe('NOT_JSON')
    expect(await code(asFile(document))).toBe('accepted')
  })

  type Mutation = [name: string, mutate: (document: BackupDocument) => void]
  const item = (document: BackupDocument, name: string) =>
    document.data.items.find((entry) => entry.name === name) as unknown as Record<string, any>
  const mutations: Mutation[] = [
    ['fractional amount', (d) => (item(d, '取消了').price = 100.5)],
    ['negative amount', (d) => (item(d, '取消了').price = -1)],
    ['unsafe amount', (d) => (item(d, '取消了').price = 2 ** 60)],
    ['amount as text', (d) => (item(d, '取消了').price = '1000')],
    ['deposit above price', (d) => (item(d, '取消了').deposit = yuan(9999))],
    ['unknown currency', (d) => (item(d, '取消了').currency = 'EUR')],
    ['unknown lifecycle', (d) => (item(d, '取消了').lifecycle = 'LOST')],
    ['invalid date', (d) => (item(d, '取消了').deadline = '2026-02-30')],
    ['invalid time zone', (d) => (item(d, '取消了').timeZone = 'Moon/Base')],
    ['unsafe id', (d) => (item(d, '取消了').id = '../../etc/passwd')],
    ['script link', (d) => (item(d, '心愿').url = 'javascript:alert(1)')],
    ['script link to a shop', (d) => (item(d, '心愿').shopUrl = 'javascript:alert(1)')],
    ['unknown restock status', (d) => (item(d, '心愿').restockStatus = 'YES')],
    ['oversized text', (d) => (item(d, '取消了').name = '裙'.repeat(500))],
    ['duplicate record', (d) => (item(d, '取消了').id = item(d, '心愿').id)],
    ['removed record', (d) => d.data.items.pop()],
    ['missing field', (d) => delete item(d, '取消了').fees],
    ['payment for a missing fee', (d) => (item(d, '取消了').ledger[0].target = { kind: 'FEE', feeId: 'gone' })],
    ['orphaned refund', (d) => (item(d, '退过款的裙子').ledger[2].originalPaymentId = 'gone')],
    ['excess refund', (d) => (item(d, '退过款的裙子').ledger[2].amount = yuan(800))],
    ['refund on another target', (d) => (item(d, '退过款的裙子').ledger[2].target = { kind: 'DEPOSIT' })],
    ['zero payment', (d) => (item(d, '取消了').ledger[0].amount = 0)],
    ['wish with payments', (d) => (item(d, '心愿').ledger = structuredClone(item(d, '取消了').ledger))],
  ]
  it.each(mutations)('rejects %s', async (_name, mutate) => {
    const document = await lightDocument()
    mutate(document)
    expect(await code(asFile(document))).toBe('INVALID_DATA')
  })

  it('strips invisible control characters and unknown fields', async () => {
    const document = await lightDocument()
    Object.assign(item(document, '取消了'), { name: '取消\u202E了\u0000', surprise: '<img src=x onerror=alert(1)>' })
    const { document: parsed } = await parseBackupFile(asFile(document))
    const restored = parsed.data.items.find((entry) => entry.lifecycle === 'CANCELLED')
    expect(restored?.name).toBe('取消了')
    expect(restored).not.toHaveProperty('surprise')
  })

  async function archiveFiles(): Promise<Record<string, Uint8Array>> {
    const db = openDevice()
    await fillDevice(db)
    const { file } = await buildFullBackup(db, await readSnapshot(db), options)
    return unzipSync(new Uint8Array(await file.arrayBuffer()))
  }
  const pack = (files: Zippable) => new Blob([zipSync(files) as Uint8Array<ArrayBuffer>])

  it('rejects damaged, incomplete and manipulated archives', async () => {
    const files = await archiveFiles()
    const image = Object.keys(files).find((path) => path.startsWith('images/')) as string
    expect(await code(pack(files))).toBe('accepted')

    const whole = new Uint8Array(await pack(files).arrayBuffer())
    expect(await code(new Blob([whole.slice(0, whole.length / 2)]))).toBe('CORRUPT_ARCHIVE')

    const { [image]: _removed, ...incomplete } = files
    expect(await code(pack(incomplete))).toBe('MISSING_FILE')
    const { 'manifest.json': _manifest, ...anonymous } = files
    expect(await code(pack(anonymous))).toBe('MISSING_FILE')

    const flipped = files[image]!.slice()
    flipped[20] = flipped[20]! ^ 0xff
    expect(await code(pack({ ...files, [image]: flipped }))).toBe('CHECKSUM')

    expect(await code(pack({ ...files, 'images/extra.jpg': files[image]! }))).toBe('FORBIDDEN_PATH')
    for (const path of ['../evil.jpg', '/etc/passwd', 'images/../../x.jpg', 'C:\\x.jpg', 'notes.txt', '__proto__', 'images/a.svg']) {
      expect(await code(pack(Object.fromEntries([...Object.entries(files), [path, strToU8('x')]])))).toBe('FORBIDDEN_PATH')
    }
  })

  it('rejects something that only claims to be a photo', async () => {
    const files = await archiveFiles()
    const image = Object.keys(files).find((path) => path.startsWith('images/')) as string
    const fake = strToU8('<html>'.padEnd(files[image]!.byteLength, ' ')) as Uint8Array<ArrayBuffer>
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json'])) as ArchiveManifest
    manifest.files.find((entry) => entry.path === image)!.sha256 = await sha256Hex(fake)
    const forged = { ...files, [image]: fake, 'manifest.json': strToU8(JSON.stringify(manifest)) }
    expect(await code(pack(forged))).toBe('INVALID_DATA')
  })

  it('refuses archives that expand beyond the limit without expanding them', async () => {
    const files = await archiveFiles()
    // 41 MB of zeros compress to a few kilobytes.
    const bomb = pack({ ...files, 'images/bomb.jpg': new Uint8Array(41 * 1024 * 1024) })
    expect(bomb.size).toBeLessThan(1024 * 1024)
    expect(await code(bomb)).toBe('TOO_LARGE')
  })

  it('rolls back completely when storage runs out during a restore', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await fillDevice(source)
    await addItem(target, payDeposit(makeItem({ name: '原有记录' }), yuan(300)))
    const { file } = await buildFullBackup(source, await readSnapshot(source), options)
    const before = await dump(target)
    let writes = 0
    target.photoFiles.hook('creating', () => {
      writes += 1
      if (writes === 2) throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })
    await expect(restoreInto(target, file)).rejects.toBeDefined()
    expect(writes).toBe(2)
    expect(await dump(target)).toEqual(before)
  })
})

describe('restored state', () => {
  it('counts as unprotected and keeps earlier confirmations and the mailbox', async () => {
    const db = openDevice()
    await fillDevice(db)
    const confirmed = { backupId: 'old', revision: 3, exportedAt: NOW, confirmedAt: NOW }
    const state = await readMeta(db, 'backup')
    await writeMeta(db, 'backup', { ...state, confirmed: { light: confirmed, full: null } })
    const { file, record } = buildLightBackup(await readSnapshot(db), options)
    await restoreInto(db, file)
    const { revision } = await readMeta(db, 'ledger')
    expect(revision).toBe(record.revision + 1)
    expect((await db.items.toArray()).every((entry) => entry.revision === revision)).toBe(true)
    expect((await readMeta(db, 'backup')).confirmed).toEqual({ light: confirmed, full: null })
    expect(await readMeta(db, 'backupEmail')).toBe('someone@example.com')
    expect(await readMeta(db, 'lastRestore')).toMatchObject({ backupId: 'backup-1', format: 'light' })
  })

  it('carries reallocated overpayments', async () => {
    const [source, target] = [openDevice(), openDevice()]
    const moved = reallocateExcess(
      payDeposit(makeItem(), yuan(320)),
      { from: DEPOSIT_TARGET, to: BALANCE_TARGET, amount: yuan(20), note: '' },
      context(),
    )
    await addItem(source, moved)
    await restoreInto(target, buildLightBackup(await readSnapshot(source), options).file)
    expect(facts(await target.items.toArray())).toEqual(facts(await source.items.toArray()))
  })
})

describe('schema migrations', () => {
  it('runs every step in order and stamps the new version', () => {
    const steps = {
      1: (raw: Record<string, unknown>) => ({ ...raw, log: ['1→2'] }),
      2: (raw: Record<string, unknown>) => ({ ...raw, log: [...(raw.log as string[]), '2→3'] }),
    }
    expect(migrate({ schemaVersion: 1 }, 1, 3, steps)).toEqual({ schemaVersion: 3, log: ['1→2', '2→3'] })
    expect(() => migrate({ schemaVersion: 1 }, 1, 4, steps)).toThrow()
  })
})

import { readFile } from 'node:fs/promises'
import { liveQuery } from 'dexie'
import { describe, expect, it } from 'vitest'
import { buildLightBackup, readSnapshot } from '@/backup/export'
import type { BackupDocument } from '@/backup/format'
import { parseBackupFile } from '@/backup/import'
import { commitRestore, previewRestore } from '@/backup/restore'
import { computeFinance } from '@/domain/finance'
import { applyValues, formFromItem, parseItemForm, type FormKind, type ItemForm } from '@/domain/form'
import {
  assertItemInvariants,
  cancelOrder,
  confirmReceipt,
  createEmptyItem,
  moveWishToWardrobe,
  restoreOrder,
  undoReceipt,
} from '@/domain/item'
import {
  buildView,
  computeMetrics,
  distinctBrands,
  distinctShopNames,
  EMPTY_PLAN_FILTER,
  filterGallery,
  filterPlans,
  matchesQuery,
  wardrobeSummary,
  type GalleryFilter,
} from '@/domain/selectors'
import { RESTOCK_STATUSES, type Item } from '@/domain/types'
import { buildItemsCsv } from '@/reports/csv'
import type { LacefolioDatabase } from '@/storage/db'
import { readMeta } from '@/storage/meta'
import { addItem, change, makePhoto, openDevice } from '../support/device'
import { makeFee, makeItem, NOW, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

/** Shop name, shop link and restock status, from the form to a restored backup. */

const now = new Date('2026-12-23T04:00:00Z')
const views = (items: Item[]) => items.map((item) => buildView(item, now))
const names = (list: { item: Item }[]) => list.map((view) => view.item.name)

const shop = { shopName: '雾月洋装 上海店', shopUrl: 'https://shop123456789.taobao.com/', restockStatus: 'PLANNED' } as const
const defaults = { shopName: null, shopUrl: null, restockStatus: 'UNKNOWN' } as const
const wish = (overrides: Partial<Item> = {}) =>
  makeItem({ lifecycle: 'WISHLIST', hasPaymentPlan: false, price: null, deposit: null, ...overrides })
const settled = (overrides: Partial<Item> = {}) => payBalance(payDeposit(makeItem(overrides), yuan(300)), yuan(700))

/** A record as version 1.0.0 stored it. */
function before(item: Item): Item {
  const { shopName: _name, shopUrl: _url, restockStatus: _status, ...rest } = item
  return rest as Item
}

/** What is really stored on the device, read without the app's own database layer. */
async function readRaw(db: LacefolioDatabase): Promise<Record<string, unknown>[]> {
  const connection = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(db.name)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const records = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
    const request = connection.transaction('items').objectStore('items').getAll()
    request.onsuccess = () => resolve(request.result as Record<string, unknown>[])
    request.onerror = () => reject(request.error)
  })
  connection.close()
  return records
}

function save(base: Item, kind: FormKind, input: Partial<ItemForm>): Item {
  const form = { ...formFromItem(base, TODAY), ...input }
  const parsed = parseItemForm(form, kind, TODAY)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  const item = applyValues(base, parsed.values, form, kind)
  assertItemInvariants(item)
  return item
}
const empty = () => createEmptyItem({ id: 'new-1', currency: 'CNY', timeZone: 'Asia/Shanghai', now: NOW })

describe('form', () => {
  const required: Record<FormKind, Partial<ItemForm>> = {
    PLAN: { name: '月光花园', priceText: '1000', depositText: '300' },
    WISH: { name: '月光花园' },
    WARDROBE: { name: '月光花园' },
  }
  const kinds = ['PLAN', 'WISH', 'WARDROBE'] as const

  it.each(kinds)('needs none of the new fields: %s', (kind) => {
    expect(save(empty(), kind, required[kind])).toMatchObject(defaults)
  })

  it.each(kinds)('stores each of them on its own: %s', (kind) => {
    expect(save(empty(), kind, { ...required[kind], shopName: ' 雾月洋装「上海店」 ＆ ロリータ\u3000' })).toMatchObject({
      ...defaults,
      shopName: '雾月洋装「上海店」 ＆ ロリータ',
    })
    expect(save(empty(), kind, { ...required[kind], shopUrl: shop.shopUrl })).toMatchObject({ ...defaults, shopUrl: shop.shopUrl })
    expect(save(empty(), kind, { ...required[kind], restockStatus: 'NOT_PLANNED' })).toMatchObject({
      ...defaults,
      restockStatus: 'NOT_PLANNED',
    })
  })

  it('takes the address out of a sharing message', () => {
    const text = '【淘宝】https://m.tb.cn/h.5AbCdEf?tk=XyZ CZ0001 「雾月洋装」点击链接直接打开'
    expect(save(empty(), 'WISH', { name: '月光花园', shopUrl: text }).shopUrl).toBe('https://m.tb.cn/h.5AbCdEf?tk=XyZ')
  })

  it('reports unusable input at its field', () => {
    const errors = (input: Partial<ItemForm>) => {
      const parsed = parseItemForm({ ...formFromItem(wish(), TODAY), ...input }, 'WISH', TODAY)
      return parsed.ok ? {} : parsed.errors
    }
    expect(errors({ shopUrl: '雾月洋装' })).toEqual({ shopUrl: expect.stringContaining('没有找到有效网址') })
    expect(errors({ shopUrl: 'javascript:alert(1)' })).toEqual({ shopUrl: expect.stringContaining('安全') })
    expect(errors({ shopUrl: 'https://a.example.com/ https://b.example.com/' })).toEqual({
      shopUrl: expect.stringContaining('多个网址'),
    })
    expect(errors({ shopName: '店'.repeat(101) })).toEqual({ shopName: '最多 100 个字' })
    expect(errors({ shopName: '店'.repeat(100), shopUrl: `https://example.com/${'a'.repeat(1900)}` })).toEqual({})
  })

  it('keeps brand and product link apart from shop name and shop link', () => {
    const item = makeItem({ brand: '星屑工坊', url: 'https://example.com/dress/1', ...shop })
    expect(save(item, 'PLAN', { shopName: '另一家店', shopUrl: 'https://b.example.com/' })).toEqual({
      ...item,
      shopName: '另一家店',
      shopUrl: 'https://b.example.com/',
    })
    expect(save(item, 'PLAN', { brand: '蔷薇信', url: '' })).toEqual({ ...item, brand: '蔷薇信', url: '' })
    expect(save(item, 'PLAN', { shopName: ' ', shopUrl: '' })).toEqual({ ...item, shopName: null, shopUrl: null })
  })

  it('changes nothing when a record is opened and saved again', () => {
    for (const [item, kind] of [[makeItem(shop), 'PLAN'], [wish(shop), 'WISH'], [wish(), 'WISH']] as const) {
      expect(save(item, kind, {})).toEqual(item)
    }
  })
})

describe('moving a dress between the modules', () => {
  it('keeps the shop information from the wish to the wardrobe', () => {
    const plan = save(wish(shop), 'PLAN', { priceText: '1000', depositText: '300' })
    expect(plan).toMatchObject({ ...shop, lifecycle: 'PLANNED', price: yuan(1000), deposit: yuan(300), ledger: [] })
    const owned = confirmReceipt(payDeposit(plan, yuan(300)), TODAY)
    expect(owned).toMatchObject({ ...shop, lifecycle: 'OWNED' })
    expect(undoReceipt(owned)).toMatchObject(shop)
    expect(restoreOrder(cancelOrder(plan, TODAY))).toMatchObject(shop)
    expect(moveWishToWardrobe(wish(shop), TODAY)).toMatchObject({ ...shop, lifecycle: 'OWNED' })
  })

  it('copies it for a second purchase of the same dress', () => {
    const copy = save(empty(), 'PLAN', formFromItem(settled(shop), TODAY))
    expect(copy).toMatchObject({ ...shop, id: 'new-1', ledger: [] })
  })
})

describe('restock status', () => {
  const orders = [
    makeItem({ deadline: '2026-12-20', fees: [makeFee('SEPARATE', yuan(30)), makeFee('BUNDLED', null)] }),
    settled(),
    confirmReceipt(settled(), TODAY),
    cancelOrder(payDeposit(makeItem(), yuan(300)), TODAY),
    makeItem({ price: null }),
    wish({ referencePrice: yuan(860) }),
  ]
  const totals = (items: Item[]) => {
    const all = views(items)
    const metrics = Object.values(computeMetrics(all)).map((metric) => [metric.totals, metric.contributions.length, metric.unknown.length])
    return [metrics, wardrobeSummary(all), all.map(({ finance, stage, urgency, next }) => ({ finance, stage, urgency, next: next.kind }))]
  }

  it('never affects payments, totals, deadlines or the lifecycle', () => {
    const expected = totals(orders)
    for (const restockStatus of RESTOCK_STATUSES) {
      const changed = orders.map((item) => ({ ...item, restockStatus }))
      changed.forEach(assertItemInvariants)
      expect(totals(changed)).toEqual(expected)
    }
  })

  it('leaves everything else in a paid record as it is', async () => {
    const db = openDevice()
    const item = await addItem(db, confirmReceipt(settled({ fees: [makeFee('SEPARATE', yuan(30))] }), TODAY))
    for (const restockStatus of ['PLANNED', 'NOT_PLANNED', 'UNKNOWN'] as const) {
      const current = (await db.items.get(item.id))!
      const saved = await change(db, current, (record) => save(record, 'WARDROBE', { restockStatus }))
      expect(saved).toEqual({ ...item, restockStatus, revision: saved.revision })
      expect(computeFinance(saved)).toEqual(computeFinance(item))
    }
  })

  it('refuses anything but the three known values', () => {
    expect(() => assertItemInvariants(makeItem({ restockStatus: 'MAYBE' as never }))).toThrow('再贩计划无效')
    expect(() => assertItemInvariants(makeItem({ shopUrl: 'javascript:alert(1)' }))).toThrow('店家链接无效')
    expect(() => assertItemInvariants(makeItem({ shopName: '店'.repeat(101) }))).toThrow()
  })
})

describe('records from before the update', () => {
  async function oldDevice() {
    const db = openDevice()
    const photo = await makePhoto(7)
    const paid = await addItem(db, settled({ name: '旧记录', notes: '备注', photoIds: [photo.meta.id] }), [photo])
    const old = [before(paid), before({ ...wish({ name: '旧心愿' }), revision: 1, createdRevision: 1 })]
    await db.items.bulkPut(old)
    return { db, old, paid }
  }

  it('read with defaults everywhere, but stay untouched on the device', async () => {
    const { db, old, paid } = await oldDevice()
    const raw = await readRaw(db)
    expect(raw.some((record) => 'restockStatus' in record || 'shopName' in record)).toBe(false)

    const complete = old.map((item) => ({ ...item, ...defaults })).sort((a, b) => a.id.localeCompare(b.id))
    const sorted = (items: Item[]) => items.sort((a, b) => a.id.localeCompare(b.id))
    expect(sorted(await db.items.toArray())).toEqual(complete)
    expect(await db.items.get(paid.id)).toEqual(paid)
    expect(await db.items.where('photoIds').equals(paid.photoIds[0]!).first()).toEqual(paid)
    expect(sorted((await readSnapshot(db)).items)).toEqual(complete)
    const live = await new Promise<Item[]>((resolve, reject) => {
      const subscription = liveQuery(() => db.items.toArray()).subscribe({
        next: (items) => {
          resolve(items)
          setTimeout(() => subscription.unsubscribe())
        },
        error: reject,
      })
    })
    expect(sorted(live)).toEqual(complete)
    expect(await db.items.get('no-such-record')).toBeUndefined()

    expect(await readRaw(db)).toEqual(raw)
    expect((await readMeta(db, 'ledger')).revision).toBe(1)
  })

  it('keep their id, payments, photos and notes when they are edited', async () => {
    const { db, paid } = await oldDevice()
    const same = await change(db, paid, (current) => save(current, 'PLAN', {}))
    expect(same.revision).toBe(paid.revision)
    expect((await readRaw(db)).some((record) => 'restockStatus' in record)).toBe(false)

    const saved = await change(db, paid, (current) => save(current, 'PLAN', { shopName: '雾月洋装' }))
    expect(saved).toEqual({ ...paid, shopName: '雾月洋装', revision: paid.revision + 1 })
    expect(await db.items.get(paid.id)).toEqual(saved)
    expect(await db.photoFiles.count()).toBe(1)
    // Only the edited record was written.
    expect((await readRaw(db)).map((record) => [record.name, 'restockStatus' in record]).sort()).toEqual([
      ['旧心愿', false],
      ['旧记录', true],
    ])
  })
})

describe('search', () => {
  const item = makeItem({ name: '蔷薇 花园', brand: '星屑工坊', shopName: 'Misty Moon 上海店' })
  const other = makeItem({ name: '白鹭', brand: 'Misty Garden' })

  it.each(['Misty Moon', 'misty moon', 'ＭＯＯＮ', '上海', ' 上海店 ', 'Moon上海店', 'mistymoon 上海', '星屑  上海店', '蔷薇花园', '花园 moon'])(
    'finds the dress of a shop with %j',
    (query) => expect([matchesQuery(item, query), matchesQuery(other, query)]).toEqual([true, false]),
  )

  it('works without a shop name and in every list', () => {
    expect(matchesQuery(other, '上海')).toBe(false)
    expect(matchesQuery(other, 'null')).toBe(false)
    expect(matchesQuery(before(other), 'misty')).toBe(true)
    expect(names(filterPlans(views([item, other]), { ...EMPTY_PLAN_FILTER, query: '上海店' }))).toEqual(['蔷薇 花园'])
  })
})

describe('wishlist filter', () => {
  const all = views([
    wish({ name: '甲', brand: '星屑工坊', tags: ['OP'], restockStatus: 'PLANNED' }),
    wish({ name: '乙', brand: '蔷薇信', tags: ['OP'], restockStatus: 'PLANNED', shopName: '雾月' }),
    wish({ name: '丙', brand: '星屑工坊', restockStatus: 'NOT_PLANNED' }),
    wish({ name: '丁', brand: '星屑工坊' }),
  ])
  const run = (filter: Partial<GalleryFilter>) =>
    names(filterGallery(all, { query: '', brand: null, tag: null, restock: null, ...filter })).sort()

  it('shows only matching wishes and combines with the other filters', () => {
    expect(run({})).toHaveLength(4)
    expect(run({ restock: 'PLANNED' })).toEqual(['乙', '甲'])
    expect(run({ restock: 'NOT_PLANNED' })).toEqual(['丙'])
    expect(run({ restock: 'UNKNOWN' })).toEqual(['丁'])
    expect(run({ restock: 'PLANNED', brand: '星屑工坊' })).toEqual(['甲'])
    expect(run({ restock: 'PLANNED', tag: 'OP', query: '雾月' })).toEqual(['乙'])
    expect(run({ restock: 'NOT_PLANNED', tag: 'OP' })).toEqual([])
  })
})

describe('shop name suggestions', () => {
  it('offer every shop once, in the spelling that was used last', () => {
    const named = (shopName: string | null, updatedAt: string, brand = '') => makeItem({ shopName, updatedAt, brand })
    const all = views([
      named('Misty Moon上海店', '2026-12-03T00:00:00.000Z', '星屑工坊'),
      named('misty  moon 上海店', '2026-12-01T00:00:00.000Z'),
      named('ＭＩＳＴＹ MOON 上海店', '2026-12-02T00:00:00.000Z'),
      named('雾月洋装', '2026-12-01T00:00:00.000Z'),
      named(null, '2026-12-04T00:00:00.000Z'),
    ])
    expect(distinctShopNames(all).sort()).toEqual(['Misty Moon上海店', '雾月洋装'])
    expect(distinctBrands(all)).toEqual(['星屑工坊'])
  })
})

describe('backups', () => {
  const fixture = async (name: string) => new Blob([await readFile(new URL(`../fixtures/${name}`, import.meta.url))])
  async function restore(db: LacefolioDatabase, file: Blob) {
    const backup = await parseBackupFile(file)
    const { localRevision } = previewRestore(backup, await readSnapshot(db))
    await commitRestore(db, backup, { expectedRevision: localRevision, now: NOW })
    return backup
  }
  const comparable = (items: object[]) =>
    items
      .map((item) => ({ ...(item as Item), revision: 0, createdRevision: 0 }))
      .sort((a, b) => a.id.localeCompare(b.id))

  /** Written by the published version 1.0.0; the archive also contains six small pictures. */
  it.each(['backup-1.0.0.json', 'backup-1.0.0.zip'])('restore the old file %s completely, with defaults', async (name) => {
    const original = JSON.parse(await (await fixture('backup-1.0.0.json')).text()) as BackupDocument
    expect(original).toMatchObject({ schemaVersion: 1, appVersion: '1.0.0', counts: { items: 15, entries: 13 } })
    expect(original.data.items.some((item) => 'restockStatus' in item)).toBe(false)

    const db = openDevice()
    const { document, images } = await restore(db, await fixture(name))
    expect(document.schemaVersion).toBe(2)
    expect(images.size).toBe(name.endsWith('.zip') ? 6 : 0)
    expect(await db.photoFiles.count()).toBe(images.size)
    const restored = await db.items.toArray()
    expect(comparable(restored)).toEqual(comparable(original.data.items.map((item) => ({ ...item, ...defaults }))))
    // The amounts are the ones the old records themselves lead to.
    const paidBefore = original.data.items.flatMap((item) => item.ledger).reduce((sum, entry) => sum + entry.amount, 0)
    expect(restored.flatMap((item) => item.ledger).reduce((sum, entry) => sum + entry.amount, 0)).toBe(paidBefore)
  })

  it('contain the new fields of every record', async () => {
    const [source, target] = [openDevice(), openDevice()]
    await addItem(source, wish({ name: '心愿', ...shop }))
    await addItem(source, makeItem({ name: '计划' }))
    const { file } = buildLightBackup(await readSnapshot(source), { backupId: 'backup-1', now, appVersion: '1.1.0' })
    const document = JSON.parse(await file.text()) as BackupDocument
    expect(document.schemaVersion).toBe(2)
    for (const item of document.data.items) expect(item).toMatchObject(item.name === '心愿' ? shop : defaults)
    await restore(target, file)
    expect(comparable(await target.items.toArray())).toEqual(comparable(await source.items.toArray()))
  })

  it('cannot bring in a link that is unsafe or broken', async () => {
    const db = openDevice()
    await addItem(db, wish({ name: '心愿', ...shop }))
    const { file } = buildLightBackup(await readSnapshot(db), { backupId: 'backup-1', now, appVersion: '1.1.0' })
    const text = await file.text()
    const parse = (value: unknown, version = 2) => {
      const document = JSON.parse(text) as BackupDocument
      Object.assign(document.data.items[0]!, value)
      return parseBackupFile(new Blob([JSON.stringify({ ...document, schemaVersion: version })]))
    }
    const links = ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'https://taobao.com@example.com/', '雾月', 'https://localhost/', 7]
    for (const shopUrl of links) {
      for (const version of [1, 2]) await expect(parse({ shopUrl }, version)).rejects.toThrow('备份数据有误：第 1 条记录的店家链接无效。')
    }
    await expect(parse({ restockStatus: 'MAYBE' })).rejects.toThrow('备份数据有误：第 1 条记录的再贩计划无效。')
    await expect(parse({ restockStatus: true })).rejects.toThrow('再贩计划')
    await expect(parse({ shopName: '店'.repeat(101) })).rejects.toThrow('店家名称')
    expect((await parse({ shopName: ' 雾月\u202E ', shopUrl: ' ' })).document.data.items[0]).toMatchObject({ shopName: '雾月', shopUrl: null })
  })

  it('report damaged old files instead of failing over them', async () => {
    const original = JSON.parse(await (await fixture('backup-1.0.0.json')).text()) as BackupDocument
    for (const data of [undefined, null, [], {}, { items: null }, { items: [null, 1, []] }]) {
      await expect(parseBackupFile(new Blob([JSON.stringify({ ...original, data })]))).rejects.toMatchObject({ code: 'INVALID_DATA' })
    }
  })
})

describe('CSV export', () => {
  it('adds the shop columns at the end', () => {
    const csv = buildItemsCsv(views([makeItem({ name: '甲', notes: '备注', ...shop }), makeItem({ name: '乙' })]))
    const [header, first, second] = csv.slice(1).split('\r\n').map((line) => line.split(','))
    expect(header!.slice(-4)).toEqual(['备注', '店家名称', '店家链接', '再贩计划'])
    expect(header!.indexOf('备注')).toBe(26)
    expect(first!.slice(-4)).toEqual(['备注', shop.shopName, shop.shopUrl, '有再贩计划'])
    expect(second!.slice(-4)).toEqual(['', '', '', '尚未公布'])
  })
})

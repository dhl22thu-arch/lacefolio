import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { SHOP_DEFAULTS } from '@/domain/item'
import { BALANCE_TARGET, DEPOSIT_TARGET, type Item, type RestockStatus } from '@/domain/types'
import {
  addPlan,
  card,
  chooseBackup,
  dialog,
  download,
  dumpLedger,
  openScreen,
  paste,
  saveBackup,
  saveForm,
  watchClipboard,
} from './support/actions'
import { collection, inDays, paid, photos, plan } from './support/collection'
import { seedLedger } from './support/seed'
import { expect, openApp, test } from './support/test'

/** Shop name, shop link and restock status, the way a person uses them. */

const TAOBAO = 'https://shop123456789.taobao.com/'
const SHOP = { shopName: '雾月洋装 上海店', shopUrl: TAOBAO, restockStatus: 'PLANNED' } as const
const SHARED = '【淘宝】7天无理由退货 https://m.tb.cn/h.gKxYz12?tk=AbCdEfGhIjK CZ0001 「雾月洋装原创设计」\n点击链接直接打开'

const wish = (overrides: Partial<Item>) => plan({ lifecycle: 'WISHLIST', hasPaymentPlan: false, ...overrides })
const settled = (overrides: Partial<Item>) =>
  paid(paid(plan({ price: 100_000, deposit: 30_000, ...overrides }), DEPOSIT_TARGET, 30_000), BALANCE_TARGET, 70_000)

/** A record as version 1.0.0 stored it. */
function asBefore(item: Item): Item {
  const { shopName: _name, shopUrl: _url, restockStatus: _status, ...rest } = item
  return rest as Item
}

/** The section of the detail page or of the form. */
const shopSection = (page: Page) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: '店家与再贩信息' }) })
const terms = (page: Page) => shopSection(page).getByRole('term')
const shopLink = (page: Page) => shopSection(page).getByRole('link')

async function openItem(page: Page, name: string): Promise<void> {
  const item = (await dumpLedger(page)).items.find((entry) => entry.name === name)
  await openScreen(page, `/items/${String(item?.id)}`)
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function editItem(page: Page, name: string): Promise<void> {
  await openItem(page, name)
  await page.getByRole('link', { name: '编辑' }).click()
  await expect(page.getByRole('heading', { name: '编辑' })).toBeVisible()
}

/** Opens the form for a wish with a name and unfolds the optional part. */
async function startWish(page: Page, name: string): Promise<void> {
  await openScreen(page, '/new/wish')
  await page.getByLabel('裙名').fill(name)
  await page.getByRole('button', { name: /更多资料/ }).click()
}

async function saveAndLeave(page: Page): Promise<void> {
  await saveForm(page)
  await expect(page.getByRole('button', { name: '取消', exact: true })).toBeHidden()
}

const chooseStatus = (page: Page, label: string) => shopSection(page).getByText(label, { exact: true }).click()
const stored = async (page: Page, name: string) => (await dumpLedger(page)).items.find((item) => item.name === name)

test('saves every kind of record without the new fields', async ({ app }) => {
  await addPlan(app, { name: '只有计划', price: '1000', deposit: '300' })
  for (const [kind, name] of [['wish', '只有心愿'], ['wardrobe', '只有衣橱']] as const) {
    await openScreen(app, `/new/${kind}`)
    await app.getByLabel('裙名').fill(name)
    await saveAndLeave(app)
  }
  await app.reload()
  for (const name of ['只有计划', '只有心愿', '只有衣橱']) {
    expect(await stored(app, name)).toMatchObject(SHOP_DEFAULTS)
    await openItem(app, name)
    await expect(terms(app)).toHaveText(['再贩计划'])
    await expect(shopSection(app)).toContainText('尚未公布')
  }
})

test('keeps a shop name or a shop link on its own, and suggests known shops', async ({ app, server }) => {
  await startWish(app, '只有店名')
  await app.getByLabel('店家名称').fill('  雾月洋装「上海店」 & ロリータ ')
  await saveAndLeave(app)
  await startWish(app, '只有链接')
  // Every shop is offered once, whatever the brand field contains.
  await expect(shopSection(app).locator('datalist option')).toHaveCount(1)
  expect(await shopSection(app).locator('datalist option').getAttribute('value')).toBe('雾月洋装「上海店」 & ロリータ')
  await app.getByLabel('店家链接').fill('shop123456789.taobao.com')
  await saveAndLeave(app)

  await app.reload()
  await openItem(app, '只有店名')
  await expect(terms(app)).toHaveText(['店家名称', '再贩计划'])
  await expect(shopSection(app)).toContainText('雾月洋装「上海店」 & ロリータ')
  await openItem(app, '只有链接')
  await expect(terms(app)).toHaveText(['店家链接', '再贩计划'])
  await expect(shopLink(app)).toHaveText('前往淘宝店铺')
  await expect(shopLink(app)).toHaveAttribute('href', TAOBAO)
  expect(await stored(app, '只有链接')).toMatchObject({ ...SHOP_DEFAULTS, brand: '', url: '', shopUrl: TAOBAO })

  // The shop opens beside the app, which stays where it is and cannot be reached from there.
  await app.context().route(`${TAOBAO}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>shop</h1>' }))
  const opening = app.waitForEvent('popup')
  await shopLink(app).click()
  const opened = await opening
  await expect(opened).toHaveURL(TAOBAO)
  expect(await opened.evaluate(() => window.opener === null && document.referrer === '')).toBe(true)
  await expect(app.getByRole('heading', { name: '只有链接', exact: true })).toBeVisible()
  expect(app.url().startsWith(server.url)).toBe(true)
})

test('picks the address out of a pasted sharing message', async ({ app, browserName }) => {
  await startWish(app, '分享来的裙子')
  const field = app.getByLabel('店家链接')
  await paste(field, SHARED, browserName)
  await expect(field).toHaveValue('https://m.tb.cn/h.gKxYz12?tk=AbCdEfGhIjK')
  await expect(app.getByText('已从粘贴的内容里取出网址。').first()).toBeVisible()
  // A new address replaces the old one instead of being appended to it.
  await paste(field, 'https://bailu.tmall.com/shop/view_shop.htm', browserName)
  await expect(field).toHaveValue('https://bailu.tmall.com/shop/view_shop.htm')
  // Ordinary text goes to where the cursor is, as in any other field.
  await field.press('End')
  await paste(field, '?a=1', browserName)
  await expect(field).toHaveValue('https://bailu.tmall.com/shop/view_shop.htm?a=1')
  await saveAndLeave(app)
  await openItem(app, '分享来的裙子')
  await expect(shopLink(app)).toHaveText('前往天猫店铺')
})

test('lets the user choose when the text contains several addresses', async ({ app, browserName }) => {
  await startWish(app, '两个网址的裙子')
  const field = app.getByLabel('店家链接')
  await paste(field, `单品 https://item.taobao.com/item.htm?id=1001\n店铺 ${TAOBAO}`, browserName)
  await expect(app.getByText('找到 2 个网址，请选择店家的那一个。').first()).toBeVisible()
  await saveForm(app)
  await expect(app.getByText('找到多个网址，请选择其中一个')).toBeVisible()
  await expect(field).toBeFocused()
  expect(await stored(app, '两个网址的裙子')).toBeUndefined()

  await app.getByRole('button', { name: /shop123456789\.taobao\.com/ }).click()
  await expect(field).toHaveValue(TAOBAO)
  await expect(app.getByRole('button', { name: /taobao\.com/ })).toHaveCount(0)
  await expect(app.getByText('找到多个网址，请选择其中一个')).toBeHidden()
  await saveAndLeave(app)
  expect(await stored(app, '两个网址的裙子')).toMatchObject({ shopUrl: TAOBAO, url: '' })
})

test('explains in Chinese why a link cannot be saved, and never stores an unsafe one', async ({ app }) => {
  await startWish(app, '链接有误的裙子')
  const field = app.getByLabel('店家链接')
  const missing = '没有找到有效网址，请粘贴以 https:// 开头的链接'
  await field.fill('雾月洋装')
  await expect(app.getByText(missing)).toBeHidden()
  // Leaving the field shows the message without moving what the user is about to tap.
  const position = async () => (await shopSection(app).getByRole('group', { name: '再贩计划' }).boundingBox())?.y
  const before = await position()
  await field.blur()
  await expect(app.getByText(missing)).toBeVisible()
  expect(await position()).toBe(before)

  // The message must be found again when the optional part was folded before saving.
  await app.getByRole('button', { name: /更多资料/ }).click()
  await expect(field).toBeHidden()
  const unsafe = '为了安全，只能保存 https:// 或 http:// 网址'
  for (const [text, message] of [
    ['', missing],
    ['https://', missing],
    ['taobao', missing],
    ['javascript:alert(document.domain)', unsafe],
    ['data:text/html,<script>alert(1)</script>', unsafe],
    ['file:///C:/Users/list.html', unsafe],
    [' JavaScript:alert("https://taobao.com/")', unsafe],
  ] as const) {
    if (text !== '') await field.fill(text)
    await saveForm(app)
    await expect(app.getByText(message)).toBeVisible()
    await expect(field).toBeFocused()
    await expect(field).toHaveAttribute('aria-invalid', 'true')
  }
  expect((await dumpLedger(app)).items).toEqual([])

  await field.fill('https://www.example.com/shop')
  await expect(app.getByText(unsafe)).toBeHidden()
  await saveAndLeave(app)
  await openItem(app, '链接有误的裙子')
  await expect(shopLink(app)).toContainText('访问店铺网站')
  await expect(shopLink(app)).toContainText('www.example.com')
})

test('shows a planned restock as a badge and follows every change at once', async ({ app, server }) => {
  await startWish(app, '会再贩的裙子')
  await expect(app.getByRole('radio', { name: '尚未公布' })).toBeChecked()
  await chooseStatus(app, '有再贩')
  await saveAndLeave(app)
  await openScreen(app, '/wishlist')
  const badge = (page: Page) => card(page, '会再贩的裙子').getByText('有再贩', { exact: true })
  await expect(badge(app)).toBeVisible()
  await openItem(app, '会再贩的裙子')
  await expect(shopSection(app)).toContainText('有再贩计划')

  // The same record in two more tabs: neither of them is touched afterwards.
  const [list, details] = [await app.context().newPage(), await app.context().newPage()]
  await openApp(list, server.url)
  await openScreen(list, '/wishlist')
  await expect(badge(list)).toBeVisible()
  await openApp(details, server.url)
  await openItem(details, '会再贩的裙子')
  await expect(shopSection(details)).toContainText('有再贩计划')

  await editItem(app, '会再贩的裙子')
  await expect(app.getByRole('radio', { name: '有再贩', exact: true })).toBeChecked()
  await chooseStatus(app, '暂无再贩')
  await saveAndLeave(app)
  await expect(shopSection(app)).toContainText('暂无再贩计划')
  await expect(shopSection(details)).toContainText('暂无再贩计划')
  await expect(card(list, '会再贩的裙子')).toBeVisible()
  await expect(badge(list)).toHaveCount(0)
  await openScreen(app, '/wishlist')
  await expect(badge(app)).toHaveCount(0)
})

test('opens records from before the update with an unknown restock status', async ({ app }) => {
  const old = [settled({ name: '旧计划', notes: '旧备注', photoIds: ['photo-1'] }), wish({ name: '旧心愿', brand: '星屑工坊' })].map(asBefore)
  await seedLedger(app, old, photos.slice(0, 1))
  const before = await dumpLedger(app)
  expect(before.items.some((item) => 'restockStatus' in item)).toBe(false)
  for (const name of ['旧计划', '旧心愿']) {
    await openItem(app, name)
    await expect(terms(app)).toHaveText(['再贩计划'])
    await expect(shopSection(app)).toContainText('尚未公布')
  }
  await openScreen(app, '/wishlist')
  await app.getByRole('combobox', { name: '再贩计划' }).selectOption({ label: '尚未公布' })
  await expect(card(app, '旧心愿')).toBeVisible()
  // Looking at old records does not rewrite them.
  expect(await dumpLedger(app)).toEqual(before)

  // Editing one adds the new fields and keeps everything else.
  await editItem(app, '旧计划')
  await app.getByLabel('店家名称').fill('雾月洋装')
  await saveAndLeave(app)
  const after = await dumpLedger(app)
  const [plain, edited] = [before, after].map(({ items }) => items.find((item) => item.name === '旧计划')!)
  expect(edited).toEqual({ ...plain, ...SHOP_DEFAULTS, shopName: '雾月洋装', revision: edited!.revision, updatedAt: edited!.updatedAt })
  expect(after.photos).toEqual(before.photos)
  expect(after.items.find((item) => item.name === '旧心愿')).toEqual(before.items.find((item) => item.name === '旧心愿'))
})

test('continues a draft that was started before the update', async ({ app }) => {
  await openScreen(app, '/new/wish')
  await app.getByLabel('裙名').fill('旧版里没写完的心愿')
  await app.getByRole('button', { name: '取消', exact: true }).click()
  await app.getByRole('button', { name: '保留草稿' }).click()
  await expect(app.getByRole('button', { name: '取消', exact: true })).toBeHidden()
  // Version 1.0.0 did not know the new fields, so its drafts do not contain them.
  const aged = await app.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('lacefolio')
      request.onsuccess = () => resolve(request.result)
    })
    const transaction = database.transaction('drafts', 'readwrite')
    const store = transaction.objectStore('drafts')
    const reading = store.getAll()
    let count = 0
    reading.onsuccess = () => {
      for (const draft of reading.result as { form: Record<string, unknown>; base: Record<string, unknown> }[]) {
        for (const form of [draft.form, draft.base]) {
          for (const field of ['shopName', 'shopUrl', 'restockStatus']) if (delete form[field]) count += 1
        }
        store.put(draft)
      }
    }
    await new Promise((resolve) => (transaction.oncomplete = resolve))
    database.close()
    return count
  })
  expect(aged).toBe(6)

  await app.reload()
  await openScreen(app, '/new/wish')
  await expect(app.getByText('没有保存的内容')).toBeVisible()
  await expect(app.getByLabel('裙名')).toHaveValue('旧版里没写完的心愿')
  await app.getByRole('button', { name: /更多资料/ }).click()
  await expect(app.getByLabel('店家链接')).toHaveValue('')
  await expect(app.getByRole('radio', { name: '尚未公布' })).toBeChecked()
  await app.getByLabel('店家名称').fill('雾月洋装')
  await saveAndLeave(app)
  expect(await stored(app, '旧版里没写完的心愿')).toMatchObject({ ...SHOP_DEFAULTS, shopName: '雾月洋装' })
})

test('changes shop name and shop link without touching brand and product link', async ({ app }) => {
  const product = 'https://example.com/dress/1'
  await seedLedger(app, [wish({ name: '极光邮差', brand: '星屑工坊', url: product, ...SHOP })])
  await editItem(app, '极光邮差')
  await expect(app.getByLabel('品牌')).toHaveValue('星屑工坊')
  await app.getByLabel('店家名称').fill('星屑工坊 杭州店')
  await saveAndLeave(app)
  expect(await stored(app, '极光邮差')).toMatchObject({ ...SHOP, shopName: '星屑工坊 杭州店', brand: '星屑工坊', url: product })
  await expect(shopLink(app)).toBeVisible()

  await editItem(app, '极光邮差')
  await app.getByLabel('店家链接').fill('')
  await app.getByLabel('店家名称').fill(' ')
  await saveAndLeave(app)
  await expect(terms(app)).toHaveText(['再贩计划'])
  await expect(shopLink(app)).toHaveCount(0)
  await expect(app.getByRole('link', { name: '来源链接' })).toHaveAttribute('href', product)
  expect(await stored(app, '极光邮差')).toMatchObject({ shopName: null, shopUrl: null, brand: '星屑工坊', url: product })
})

test('copies the shop link and names the destination by its host', async ({ app, browserName }) => {
  const links = {
    淘宝短链接: ['https://m.tb.cn/h.gKxYz12?tk=AbCdEfGhIjK', '前往淘宝店铺'],
    天猫: ['https://bailu.tmall.com/', '前往天猫店铺'],
    官网: ['https://www.example.com/shop?from=taobao.com', '访问店铺网站www.example.com'],
    冒充淘宝: ['https://taobao.com.example.com/', '访问店铺网站taobao.com.example.com'],
  }
  // Something that must never have been stored. It is shown as if there was no link.
  const unsafe = wish({ name: '不安全', shopUrl: 'javascript:alert(1)' })
  await seedLedger(app, [unsafe, ...Object.entries(links).map(([name, [shopUrl]]) => wish({ name, shopUrl }))])
  const copiedText = await watchClipboard(app, browserName)
  for (const [name, [url, label]] of Object.entries(links)) {
    await openItem(app, name)
    await expect(shopLink(app)).toHaveText(label!)
    await expect(shopLink(app)).toHaveAttribute('href', url!)
    await expect(shopLink(app)).toHaveAttribute('target', '_blank')
    await app.getByRole('button', { name: '复制店家链接' }).click()
    await expect(app.getByText('已复制店家链接').first()).toBeVisible()
    expect(await copiedText()).toBe(url)
  }
  await openItem(app, '不安全')
  await expect(terms(app)).toHaveText(['再贩计划'])
  await expect(app.locator('main a[href^="javascript"]')).toHaveCount(0)
})

test('finds dresses by their shop and filters the wishlist by restock status', async ({ app }) => {
  const statuses: [string, RestockStatus, Partial<Item>][] = [
    ['甲裙', 'PLANNED', { brand: '星屑工坊', shopName: 'Misty Moon 上海店' }],
    ['乙裙', 'PLANNED', { brand: '蔷薇信' }],
    ['丙裙', 'NOT_PLANNED', { brand: '星屑工坊' }],
    ['丁裙', 'UNKNOWN', { brand: '星屑工坊' }],
  ]
  await seedLedger(app, [
    ...statuses.map(([name, restockStatus, rest]) => wish({ name, restockStatus, ...rest })),
    plan({ name: '计划裙', price: 50_000, shopName: 'Misty Moon 上海店' }),
    plan({ name: '另一条计划', price: 50_000 }),
    plan({ name: '衣橱裙', lifecycle: 'OWNED', hasPaymentPlan: false, shopName: 'Misty Moon 上海店' }),
    plan({ name: '另一条裙子', lifecycle: 'OWNED', hasPaymentPlan: false }),
  ])
  const shown = async (...names: string[]) => {
    await expect(app.getByRole('article')).toHaveCount(names.length)
    for (const name of names) await expect(card(app, name)).toBeVisible()
  }
  for (const [path, name] of [['/', '计划裙'], ['/wardrobe', '衣橱裙'], ['/wishlist', '甲裙']] as const) {
    await openScreen(app, path)
    await app.getByRole('searchbox').fill(' misty  上海 ')
    await shown(name)
  }
  await app.getByRole('searchbox').fill('')
  await shown('甲裙', '乙裙', '丙裙', '丁裙')

  const filter = app.getByRole('combobox', { name: '再贩计划' })
  await expect(filter.getByRole('option')).toHaveText(['全部', '有再贩计划', '暂无再贩计划', '尚未公布'])
  await filter.selectOption({ label: '有再贩计划' })
  await shown('甲裙', '乙裙')
  await filter.selectOption({ label: '尚未公布' })
  await shown('丁裙')
  await filter.selectOption({ label: '暂无再贩计划' })
  await shown('丙裙')
  // Together with the other filters, and all of them can be cleared at once.
  await app.getByRole('group', { name: '按品牌筛选' }).getByText('蔷薇信').click()
  await shown()
  await expect(app.getByText('没有符合条件的心愿')).toBeVisible()
  await filter.selectOption({ label: '有再贩计划' })
  await shown('乙裙')
  await app.getByRole('searchbox').fill('上海')
  await app.getByRole('button', { name: '清除全部条件' }).click()
  await shown('甲裙', '乙裙', '丙裙', '丁裙')
  await expect(filter.locator('option:checked')).toHaveText('全部')
})

test('carries the shop information from the wish to the wardrobe and into a copy', async ({ app }) => {
  await seedLedger(app, [wish({ name: '极光邮差', brand: '月岛制衣所', ...SHOP })])
  const complete = async () => {
    await expect(shopSection(app)).toContainText(SHOP.shopName)
    await expect(shopLink(app)).toHaveAttribute('href', SHOP.shopUrl)
    await expect(shopSection(app)).toContainText('有再贩计划')
  }
  await openItem(app, '极光邮差')
  await complete()
  await app.getByRole('link', { name: '转为定尾计划' }).click()
  await app.getByLabel('商品总价').fill('860')
  await app.getByLabel('约定定金').fill('200')
  await app.getByRole('switch', { name: '定金已支付' }).check()
  await saveAndLeave(app)
  await complete()
  expect(await stored(app, '极光邮差')).toMatchObject({ ...SHOP, lifecycle: 'PLANNED', price: 86_000, deposit: 20_000 })
  const { ledger } = (await stored(app, '极光邮差'))!

  await app.getByRole('button', { name: '确认收货' }).click()
  await dialog(app, '确认收货').getByRole('button', { name: '确认收货' }).click()
  await expect(dialog(app, '确认收货')).toBeHidden()
  await complete()
  expect(await stored(app, '极光邮差')).toMatchObject({ ...SHOP, lifecycle: 'OWNED', price: 86_000, deposit: 20_000, ledger })

  await app.getByRole('button', { name: /再买一件/ }).click()
  await expect(app.getByLabel('店家名称')).toHaveValue(SHOP.shopName)
  await expect(app.getByLabel('店家链接')).toHaveValue(SHOP.shopUrl)
  await expect(app.getByRole('radio', { name: '有再贩', exact: true })).toBeChecked()
})

test('leaves payments and totals alone when the restock status of a paid dress changes', async ({ app }) => {
  const rest = collection().slice(0, 4)
  await seedLedger(app, [settled({ name: '付清的裙子', deadline: inDays(-3) }), ...rest], photos)
  const summary = async () => {
    await openScreen(app, '/')
    await expect(app.getByRole('link', { name: /已付定金/ })).toBeVisible()
    return app.locator('main a[href*="totals"]').allInnerTexts()
  }
  const totals = await summary()
  expect(totals.length).toBeGreaterThanOrEqual(4)
  const before = (await stored(app, '付清的裙子'))!
  await openItem(app, '付清的裙子')
  const money = await app.locator('main .money').allInnerTexts()
  for (const [label, restockStatus] of [['有再贩', 'PLANNED'], ['暂无再贩', 'NOT_PLANNED'], ['尚未公布', 'UNKNOWN']] as const) {
    await editItem(app, '付清的裙子')
    await chooseStatus(app, label)
    await saveAndLeave(app)
    const after = (await stored(app, '付清的裙子'))!
    expect(after).toEqual({ ...before, restockStatus, revision: after.revision, updatedAt: after.updatedAt })
    expect(await app.locator('main .money').allInnerTexts()).toEqual(money)
  }
  expect(await summary()).toEqual(totals)
})

test('restores the shop information from both kinds of backup and exports it as a table', async ({ app, newDevice }) => {
  await seedLedger(app, [wish({ name: '极光邮差', photoIds: ['photo-1'], ...SHOP }), settled({ name: '付清的裙子', restockStatus: 'NOT_PLANNED' })], photos.slice(0, 1))
  await openScreen(app, '/backup')
  const files = [await saveBackup(app, '轻量备份'), await saveBackup(app, '完整备份')]
  const table = await download(app, app.getByRole('button', { name: /导出记录表格/ }))
  expect(table.buffer.toString('utf8')).toContain(`,${SHOP.shopName},${SHOP.shopUrl},有再贩计划\r\n`)
  for (const file of files) {
    const phone = await newDevice()
    await chooseBackup(phone, file)
    await phone.getByRole('button', { name: '恢复到这台设备' }).click()
    await expect(phone.getByRole('heading', { name: '账本已恢复' })).toBeVisible()
    expect(await stored(phone, '极光邮差')).toMatchObject(SHOP)
    expect(await stored(phone, '付清的裙子')).toMatchObject({ ...SHOP_DEFAULTS, restockStatus: 'NOT_PLANNED' })
    await phone.reload()
    await openItem(phone, '极光邮差')
    await expect(shopLink(phone)).toHaveText('前往淘宝店铺')
  }
})

test('restores backups made with version 1.0.0', async ({ app, newDevice }) => {
  const read = async (name: string) => ({
    name,
    mimeType: name.endsWith('.zip') ? 'application/zip' : 'application/json',
    buffer: await readFile(new URL(`../fixtures/${name}`, import.meta.url)),
  })
  const original = JSON.parse((await read('backup-1.0.0.json')).buffer.toString('utf8')) as { data: { items: Item[] } }
  for (const [page, name, pictures] of [[app, 'backup-1.0.0.json', 0], [await newDevice(), 'backup-1.0.0.zip', 6]] as const) {
    await chooseBackup(page, await read(name))
    await page.getByRole('button', { name: '恢复到这台设备' }).click()
    await expect(page.getByRole('heading', { name: '账本已恢复' })).toBeVisible()
    const { items, photos: restored } = await dumpLedger(page)
    expect(restored).toHaveLength(pictures)
    expect(items).toHaveLength(original.data.items.length)
    for (const item of original.data.items) {
      const { revision: _revision, createdRevision: _created, ...rest } = item
      expect(items.find((entry) => entry.id === item.id)).toMatchObject({ ...rest, ...SHOP_DEFAULTS })
    }
    await openItem(page, '极光邮差')
    await expect(shopSection(page)).toContainText('尚未公布')
  }
})

test('refuses a backup whose shop link could run code', async ({ app }) => {
  await seedLedger(app, [wish({ name: '极光邮差', ...SHOP })])
  await openScreen(app, '/backup')
  const file = await saveBackup(app, '轻量备份')
  const before = await dumpLedger(app)
  const text = file.buffer.toString('utf8').replace(TAOBAO, 'javascript:alert(1)')
  expect(text).toContain('javascript:alert(1)')
  await chooseBackup(app, { ...file, buffer: Buffer.from(text) })
  await expect(app.getByRole('alert')).toContainText('店家链接无效')
  await expect(app.getByRole('alert')).toContainText('当前账本没有任何改动')
  expect(await dumpLedger(app)).toEqual(before)
})

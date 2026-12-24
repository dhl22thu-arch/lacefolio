import type { Page } from '@playwright/test'
import {
  addPlan,
  card,
  chooseBackup,
  download,
  dumpLedger,
  financialData,
  formatCard,
  generateBackup,
  openScreen,
  saveBackup,
} from './support/actions'
import { collection, photos } from './support/collection'
import { seedLedger } from './support/seed'
import { expect, test } from './support/test'

type ShareStub = 'missing' | 'unsupported' | 'resolves' | 'AbortError' | 'NotAllowedError' | 'DataError'

/** Replaces the system share sheet. The real one must never open during a test. */
async function stubSharing(page: Page, behaviour: ShareStub): Promise<void> {
  await page.evaluate((behaviour) => {
    const define = (name: string, value: unknown) => Object.defineProperty(navigator, name, { value, configurable: true })
    const calls: { files: string[]; keys: string[]; active: boolean }[] = []
    Object.assign(window, { shareCalls: calls })
    define('canShare', behaviour === 'missing' ? undefined : () => behaviour !== 'unsupported')
    define(
      'share',
      behaviour === 'missing'
        ? undefined
        : async (data: ShareData) => {
            calls.push({
              files: (data.files ?? []).map((file) => file.name),
              keys: Object.keys(data),
              active: navigator.userActivation.isActive,
            })
            if (behaviour !== 'resolves') throw new DOMException('stub', behaviour)
          },
    )
  }, behaviour)
}

const shareCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { shareCalls: { files: string[]; keys: string[]; active: boolean }[] }).shareCalls)

test('restores a light backup on an empty device and says that photos are missing', async ({ app, newDevice }) => {
  await seedLedger(app, collection(), photos)
  await openScreen(app, '/backup')
  await expect(app.getByText('账本保存在这台设备上。清除网站数据或更换设备前，请先备份。')).toBeVisible()
  const region = await generateBackup(app, '轻量备份')
  await expect(region.getByText('不含照片')).toHaveCount(2)
  const file = await download(app, region.getByRole('button', { name: '保存到文件' }))
  expect(file.name).toMatch(/^Lacefolio_\d{4}-\d{2}-\d{2}_\d{4}\.json$/)
  await expect(region.getByText('已发起保存')).toBeVisible()

  const phone = await newDevice()
  await phone.getByRole('link', { name: '从备份恢复' }).click()
  await expect(phone.getByText('存储到文件')).toBeVisible()
  await phone.locator('input[type=file]').setInputFiles(file)
  await expect(phone.getByText('轻量备份不含照片，无法从这个文件找回照片')).toBeVisible()
  await expect(phone.getByText('有 6 张照片找不到')).toBeVisible()
  await expect(phone.getByText('15 条：计划 7')).toBeVisible()
  await phone.getByRole('button', { name: '恢复到这台设备' }).click()
  await expect(phone.getByRole('heading', { name: '账本已恢复' })).toBeVisible()

  const [source, restored] = [await dumpLedger(app), await dumpLedger(phone)]
  expect(financialData(restored)).toEqual(financialData(source))
  expect(restored.photos).toEqual([])
  // Restoring is not a new backup.
  await openScreen(phone, '/backup')
  await expect(phone.getByText('还没有确认过')).toHaveCount(2)
  await openScreen(phone, '/')
  for (const total of [/本月待补尾款/, /已逾期金额/, /已付定金/, /已付尾款/]) {
    const expected = await app.evaluate(() => (window.location.hash = '/')).then(() => app.getByRole('link', { name: total }).innerText())
    expect(await phone.getByRole('link', { name: total }).innerText()).toBe(expected)
  }
})

test('restores every photo from a full backup, and restoring twice changes nothing', async ({ app, newDevice }) => {
  await seedLedger(app, collection(), photos)
  await openScreen(app, '/backup')
  const region = await generateBackup(app, '完整备份')
  await expect(region.getByText('包含 6 张')).toBeVisible()
  const file = await download(app, region.getByRole('button', { name: '保存到文件' }))
  expect(file.name).toMatch(/^Lacefolio_Full_\d{4}-\d{2}-\d{2}_\d{4}\.zip$/)
  const source = await dumpLedger(app)

  const phone = await newDevice()
  await chooseBackup(phone, file)
  await expect(phone.getByText('文件里有 6 张')).toBeVisible()
  await phone.getByRole('button', { name: '恢复到这台设备' }).click()
  await expect(phone.getByRole('heading', { name: '账本已恢复' })).toBeVisible()
  const restored = await dumpLedger(phone)
  expect(financialData(restored)).toEqual(financialData(source))
  expect(restored.photos.map(({ id, stored }) => [id, stored])).toEqual(source.photos.map(({ id, sha256 }) => [id, sha256]))
  // Thumbnails are not part of the archive; they are rebuilt as soon as a photo is shown.
  await openScreen(phone, '/wardrobe')
  await expect.poll(async () => phone.locator('main img').evaluateAll((all) => all.filter((image) => (image as HTMLImageElement).naturalWidth > 0).length)).toBe(3)
  await expect.poll(async () => (await dumpLedger(phone)).photos.filter((photo) => photo.thumbnail).length).toBeGreaterThanOrEqual(3)

  // The same file again: a warning, an offer to save the current state, and no duplicates.
  await chooseBackup(phone, file)
  await expect(phone.getByText('这台设备上已有 15 条记录')).toBeVisible()
  await expect(phone.getByText('建议先给当前账本做一份完整备份')).toBeVisible()
  await phone.getByRole('button', { name: '替换当前账本并恢复' }).click()
  await phone.getByRole('button', { name: '替换并恢复' }).click()
  await expect(phone.getByRole('heading', { name: '账本已恢复' })).toBeVisible()
  const again = await dumpLedger(phone)
  expect(financialData(again)).toEqual(financialData(source))
  expect(again.photos.map(({ id, stored }) => [id, stored])).toEqual(source.photos.map(({ id, sha256 }) => [id, sha256]))
})

test('warns about newer records, and leaving the preview changes nothing', async ({ app }) => {
  await addPlan(app, { name: '先备份的裙子', price: '500', deposit: '100', depositPaid: true })
  await openScreen(app, '/backup')
  const file = await saveBackup(app, '轻量备份')
  await openScreen(app, '/')
  await card(app, '先备份的裙子').getByRole('link').click()
  await app.getByRole('link', { name: '编辑' }).click()
  await app.getByLabel('颜色').fill('雾蓝')
  await app.getByRole('button', { name: '保存', exact: true }).last().click()
  await expect(app.getByRole('heading', { name: '裙子详情' })).toBeVisible()
  await openScreen(app, '/')
  await addPlan(app, { name: '后来的裙子', price: '300' })
  const before = await dumpLedger(app)

  await chooseBackup(app, file)
  await expect(app.getByText('其中 1 条比备份更新')).toBeVisible()
  await expect(app.getByText('1 条不在备份里')).toBeVisible()
  await app.getByRole('button', { name: '替换当前账本并恢复' }).click()
  await app.getByRole('button', { name: '先不恢复' }).click()
  await app.getByRole('button', { name: '取消，换一个文件' }).click()
  expect(await dumpLedger(app)).toEqual(before)
})

test('rejects damaged and foreign files with a specific message', async ({ app }) => {
  await addPlan(app, { name: '不能丢的裙子', price: '500', deposit: '100', depositPaid: true })
  await openScreen(app, '/backup')
  const light = await saveBackup(app, '轻量备份')
  const full = await saveBackup(app, '完整备份')
  const before = await dumpLedger(app)

  const damaged = Buffer.from(full.buffer)
  damaged.fill(0, Math.floor(damaged.length / 4), Math.floor(damaged.length / 2))
  const document = JSON.parse(light.buffer.toString('utf8')) as { schemaVersion: number }
  const files = [
    { ...full, buffer: damaged },
    { ...full, buffer: full.buffer.subarray(0, full.buffer.length - 40) },
    { ...light, buffer: Buffer.from('{"items": [') },
    { ...light, buffer: Buffer.from('{"hello": "world"}') },
    { ...light, buffer: Buffer.from(JSON.stringify({ ...document, schemaVersion: 999 })) },
    { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
  ]
  const messages = new Set<string>()
  for (const file of files) {
    await chooseBackup(app, file)
    const alert = app.getByRole('alert')
    await expect(alert).toHaveText(/^\s*[\u4e00-\u9fff].*。当前账本没有任何改动。\s*$/)
    messages.add(await alert.innerText())
    await openScreen(app, '/backup')
    await expect(app.getByRole('heading', { name: '备份中心' })).toBeVisible()
  }
  expect(messages.size).toBeGreaterThanOrEqual(4)
  expect(await dumpLedger(app)).toEqual(before)
})

test('a restore that runs out of space leaves the ledger as it was', async ({ app, newDevice }) => {
  await seedLedger(app, collection(), photos)
  await openScreen(app, '/backup')
  const file = await saveBackup(app, '完整备份')

  const phone = await newDevice()
  await addPlan(phone, { name: '本机的裙子', price: '500', deposit: '100', depositPaid: true })
  const before = await dumpLedger(phone)
  await phone.evaluate(() => {
    for (const method of ['put', 'add'] as const) {
      const original = IDBObjectStore.prototype[method]
      let calls = 0
      IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
        if (this.name === 'photoFiles' && (calls += 1) > 3) throw new DOMException('full', 'QuotaExceededError')
        return original.apply(this, args)
      }
    }
  })
  await chooseBackup(phone, file)
  await phone.getByRole('button', { name: '替换当前账本并恢复' }).click()
  await phone.getByRole('button', { name: '替换并恢复' }).click()
  await expect(phone.getByRole('alert')).toContainText('存储空间不足')
  expect(await dumpLedger(phone)).toEqual(before)
})

test('sharing never counts as a delivered backup until the user confirms it', async ({ app }) => {
  await addPlan(app, { name: '要备份的裙子', price: '500', deposit: '100', depositPaid: true })
  await openScreen(app, '/backup')
  await stubSharing(app, 'resolves')
  const region = await generateBackup(app, '轻量备份')
  await expect(region.getByRole('button', { name: '我已确认收到或保存' })).toBeHidden()

  await stubSharing(app, 'AbortError')
  await region.getByRole('button', { name: '分享到邮件' }).click()
  await expect(region.getByText('已取消', { exact: true })).toBeVisible()
  await expect(region.getByRole('button', { name: '我已确认收到或保存' })).toBeHidden()

  await stubSharing(app, 'NotAllowedError')
  await region.getByRole('button', { name: '分享到邮件' }).click()
  await expect(region.getByText('分享未成功')).toBeVisible()
  await expect(app.getByText('系统没有允许这次分享')).toBeVisible()

  await stubSharing(app, 'resolves')
  await region.getByRole('button', { name: '分享到邮件' }).click()
  await expect(region.getByText('已调用分享')).toBeVisible()
  // Only the prepared file is handed over, and while the tap still counts.
  const [call] = await shareCalls(app)
  expect(call).toMatchObject({ keys: ['files'], active: true })
  expect(call?.files[0]).toMatch(/^Lacefolio_.*\.json$/)
  await expect(app.getByText('1 条更改还没有备份')).toBeVisible()
  await expect(app.getByText('还没有确认过')).toHaveCount(2)

  // An edit after the export stays unprotected even after the older file is confirmed.
  await openScreen(app, '/')
  await addPlan(app, { name: '备份之后的裙子', price: '300' })
  await openScreen(app, '/backup')
  await formatCard(app, '轻量备份').getByRole('button', { name: '我已确认收到或保存' }).click()
  await expect(formatCard(app, '轻量备份').getByText('用户确认已保存或收到')).toBeVisible()
  await expect(app.getByText('1 条更改还没有备份')).toBeVisible()
  await expect(app.getByText('还没有确认过')).toHaveCount(1)
})

test('confirming a light backup never clears pending photos', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  await openScreen(app, '/backup')
  await stubSharing(app, 'resolves')
  await generateBackup(app, '轻量备份')
  const region = formatCard(app, '轻量备份')
  await region.getByRole('button', { name: '分享到邮件' }).click()
  await region.getByRole('button', { name: '我已确认收到或保存' }).click()
  await expect(app.getByText('没有未备份的更改')).toBeVisible()
  await expect(app.getByText('6 张变动还没有完整备份')).toBeVisible()
})

test('offers saving to Files when the browser cannot share the file', async ({ app }) => {
  await addPlan(app, { name: '不能分享的裙子', price: '500' })
  await openScreen(app, '/backup')
  for (const support of ['missing', 'unsupported'] as const) {
    await stubSharing(app, support)
    await generateBackup(app, '完整备份')
    const region = formatCard(app, '完整备份')
    await expect(region.getByText('当前浏览器不能直接分享这个文件')).toBeVisible()
    await expect(region.getByRole('button', { name: '分享到邮件' })).toBeHidden()
    const file = await download(app, region.getByRole('button', { name: '保存到文件' }))
    expect(file.buffer.subarray(0, 2).toString('latin1')).toBe('PK')
  }
})

/**
 * Returns a function that tells what the app copied last. Headless Chrome has a clipboard of its
 * own. WebKit may use the one of this computer, so there the call is only recorded.
 */
async function watchClipboard(page: Page, browserName: string): Promise<() => Promise<string>> {
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    return () => page.evaluate(() => navigator.clipboard.readText())
  }
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void Object.assign(window, { copiedText: text })
  })
  return () => page.evaluate(() => (window as unknown as { copiedText: string }).copiedText)
}

test('keeps the recipient on this device and offers it for copying', async ({ app, browserName }) => {
  const copiedText = await watchClipboard(app, browserName)
  await addPlan(app, { name: '一条裙子', price: '500' })
  await openScreen(app, '/backup')
  await app.getByLabel('备份邮箱').fill('someone')
  await app.getByLabel('备份邮箱').blur()
  await expect(app.getByText('邮箱地址看起来不完整')).toBeVisible()
  await app.getByLabel('备份邮箱').fill('someone@example.com')
  await app.getByLabel('备份邮箱').blur()
  await app.getByRole('button', { name: '复制邮箱地址' }).click()
  expect(await copiedText()).toBe('someone@example.com')
  await app.getByRole('button', { name: /复制建议主题/ }).click()
  expect(await copiedText()).toMatch(/^【蕾丝手账】数据备份 \d{4}-\d{2}-\d{2}$/)

  const file = await saveBackup(app, '轻量备份')
  expect(file.buffer.toString('utf8')).not.toContain('someone@example.com')
  await app.getByRole('button', { name: '移除备份邮箱' }).click()
  await expect(app.getByLabel('备份邮箱')).toHaveValue('')
  await expect(app.getByRole('button', { name: '复制邮箱地址' })).toBeHidden()
})

test('exports readable tables and a discreet calendar', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  await openScreen(app, '/backup')
  const records = await download(app, app.getByRole('button', { name: /导出记录表格/ }))
  expect(records.name).toMatch(/^Lacefolio_Records_.*\.csv$/)
  expect(records.buffer.toString('utf8')).toContain('雾中蔷薇园 提花长款吊带裙')
  const payments = await download(app, app.getByRole('button', { name: /导出付款流水/ }))
  expect(payments.buffer.toString('utf8').trim().split('\r\n')).toHaveLength(14)

  await openScreen(app, '/settings')
  await app.getByRole('button', { name: /导出全部截止日/ }).click()
  await expect(app.getByText('只是导出那一刻的快照')).toBeVisible()
  const calendar = await download(app, app.getByRole('button', { name: '导出', exact: true }))
  const text = calendar.buffer.toString('utf8')
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(5)
  expect(text).not.toContain('蔷薇园')
})

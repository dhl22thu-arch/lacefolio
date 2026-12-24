import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { test as base } from '@playwright/test'
import { addPlan, card, chooseBackup, dumpLedger, openScreen, pay, saveBackup } from './support/actions'
import { collection, photos } from './support/collection'
import { seedLedger } from './support/seed'
import { StaticServer } from './support/staticServer'
import { expect, openApp } from './support/test'

/** These tests stop or change the web server, so each one has its own. */
const test = base.extend<{ server: StaticServer }>({
  server: async ({}, use) => {
    const server = new StaticServer()
    await server.start()
    await use(server)
    await server.stop()
  },
})

/** Opens the app and waits until it says itself that it can work offline. */
async function installApp(page: Page, server: StaticServer): Promise<void> {
  await openApp(page, server.url)
  await openScreen(page, '/settings')
  await expect(page.getByText('已就绪', { exact: true })).toBeVisible({ timeout: 10_000 })
  await openScreen(page, '/')
}

test('starts without a network, records a payment, reloads and exports backups', async ({ page, server }) => {
  await installApp(page, server)
  await seedLedger(page, collection(), photos)
  await server.stop()
  await expect(async () => {
    await expect(fetch(server.url)).rejects.toThrow()
  }).toPass()

  await page.reload()
  await expect(page.getByRole('heading', { name: '定尾计划', level: 1 })).toBeVisible()
  await pay(card(page, '星屑温室'), page, '记录尾款', '98')
  await expect(card(page, '星屑温室')).toContainText('待补尾款人民币 600.00')
  await addPlan(page, { name: '断网时添加的裙子', price: '99.90', deposit: '9.90', depositPaid: true })

  // A second start, as from the home screen, on a page that is not the entry page.
  const second = await page.context().newPage()
  await openApp(second, server.url)
  await expect(card(second, '断网时添加的裙子')).toContainText('¥90.00')
  await second.reload()
  await expect(card(second, '星屑温室')).toContainText('¥600.00')
  await card(second, '星屑温室').getByRole('link').click()
  const photo = second.getByRole('button', { name: '查看第 1 张照片，共 1 张' }).getByRole('img')
  await expect(photo).toBeVisible()
  expect(await photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)

  await openScreen(second, '/backup')
  const light = await saveBackup(second, '轻量备份')
  const full = await saveBackup(second, '完整备份')
  expect(light.buffer.toString('utf8')).toContain('断网时添加的裙子')
  const before = await dumpLedger(second)
  await chooseBackup(second, full)
  await second.getByRole('button', { name: '替换当前账本并恢复' }).click()
  await second.getByRole('button', { name: '替换并恢复' }).click()
  await expect(second.getByRole('heading', { name: '账本已恢复' })).toBeVisible()
  expect((await dumpLedger(second)).items).toHaveLength(before.items.length)
})

test('offers an update, keeps the ledger and never reloads a tab with unsaved input', async ({ page, server }) => {
  await installApp(page, server)
  await addPlan(page, { name: '更新前的裙子', price: '500', deposit: '100', depositPaid: true })
  const editing = await page.context().newPage()
  await openApp(editing, server.url)
  await editing.getByRole('link', { name: '添加定尾计划' }).click()
  await editing.getByLabel('裙名').fill('还没有保存')

  // A new version is published. It must wait until somebody agrees to use it.
  server.overrides.set('sw.js', `${await readFile('dist/sw.js', 'utf8')}\n// next version\n`)
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update())
  await expect(page.getByText('新版本已准备好')).toBeVisible()
  await page.evaluate(() => Object.assign(window, { sameDocument: true }))
  await page.getByRole('button', { name: '更新', exact: true }).click()
  await page.waitForFunction(() => !('sameDocument' in window))
  await expect(card(page, '更新前的裙子')).toContainText('¥400.00')

  await expect(editing.getByLabel('裙名')).toHaveValue('还没有保存')
  await editing.getByRole('button', { name: '取消', exact: true }).click()
  await editing.getByRole('button', { name: '保留草稿' }).click()
  await expect(editing.getByText('新版本已启用')).toBeVisible()
})

test('stays at its own path and does not answer for unknown files', async ({ page, server }) => {
  const missing: string[] = []
  page.on('response', (response) => {
    if (response.status() >= 400) missing.push(response.url())
  })
  await installApp(page, server)
  expect(missing).toEqual([])
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(server.url)
  const manifest = (await (await page.request.get(`${server.url}manifest.webmanifest`)).json()) as {
    start_url: string
    display: string
    icons: { src: string; sizes: string }[]
  }
  expect(manifest).toMatchObject({ name: '蕾丝手账', start_url: './', display: 'standalone' })
  for (const { src, sizes } of manifest.icons) {
    const image = await (await page.request.get(server.url + src)).body()
    expect(`${image.readUInt32BE(16)}x${image.readUInt32BE(20)}`).toBe(sizes)
  }
  const touchIcon = await page.locator('link[rel=apple-touch-icon]').getAttribute('href')
  const icon = await (await page.request.get(new URL(touchIcon ?? '', server.url).href)).body()
  expect(icon.readUInt32BE(16)).toBe(180)

  // Deep links are refresh-safe because the server only ever sees the entry page.
  await page.goto(`${server.url}#/backup/restore`)
  await page.reload()
  await expect(page.getByRole('heading', { name: '从备份恢复' })).toBeVisible()
})

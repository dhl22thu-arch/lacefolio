import { readFile } from 'node:fs/promises'
import { expect, type Locator, type Page } from '@playwright/test'

/** Steps shared by the browser tests, written the way a person would do them. */

/** Moves inside the app without reloading it. */
export async function openScreen(page: Page, path: string): Promise<void> {
  await page.evaluate((hash) => {
    window.location.hash = hash
  }, path)
}

export interface PlanInput {
  name: string
  price?: string
  deposit?: string
  depositPaid?: boolean
  deadline?: string
}

export async function addPlan(page: Page, input: PlanInput): Promise<void> {
  await page.getByRole('link', { name: '添加定尾计划' }).click()
  await page.getByLabel('裙名').fill(input.name)
  if (input.price === undefined) await page.getByRole('switch', { name: '价格待公布' }).check()
  else await page.getByLabel('商品总价').fill(input.price)
  if (input.deposit === undefined) await page.getByText('无定金').click()
  else await page.getByLabel('约定定金').fill(input.deposit)
  if (input.deadline) await page.getByLabel('尾款截止日').fill(input.deadline)
  if (input.depositPaid) await page.getByRole('switch', { name: '定金已支付' }).check()
  await saveForm(page)
  await expect(card(page, input.name)).toBeVisible()
}

/** Taps the large button at the end of the form. */
export async function saveForm(page: Page): Promise<void> {
  await page.getByRole('button', { name: '保存', exact: true }).last().click()
}

export function card(page: Page, name: string): Locator {
  return page.getByRole('article').filter({ hasText: name })
}

export function dialog(page: Page, name: string | RegExp): Locator {
  return page.getByRole('dialog', { name })
}

/** Records a payment in the open detail page or card. */
export async function pay(scope: Locator | Page, page: Page, label: string, amount?: string): Promise<void> {
  await scope.getByRole('button', { name: label }).first().click()
  const sheet = dialog(page, '记录付款')
  if (amount !== undefined) await sheet.getByLabel(/^实付/).fill(amount)
  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await expect(sheet).toBeHidden()
}

export type FormatName = '轻量备份' | '完整备份'

export function formatCard(page: Page, format: FormatName): Locator {
  return page.getByRole('region', { name: format })
}

export async function generateBackup(page: Page, format: FormatName): Promise<Locator> {
  const region = formatCard(page, format)
  await region.getByRole('button', { name: /生成$|^生成备份$/ }).click()
  await expect(region.getByText('已生成', { exact: true })).toBeVisible()
  return region
}

export interface SavedFile {
  name: string
  mimeType: string
  buffer: Buffer
}

/** Taps a button that starts a download and returns the file. */
export async function download(page: Page, button: Locator): Promise<SavedFile> {
  const waiting = page.waitForEvent('download')
  await button.click()
  const file = await waiting
  const name = file.suggestedFilename()
  return { name, mimeType: name.endsWith('.zip') ? 'application/zip' : '', buffer: await readFile(await file.path()) }
}

export async function saveBackup(page: Page, format: FormatName): Promise<SavedFile> {
  const region = await generateBackup(page, format)
  return download(page, region.getByRole('button', { name: '保存到文件' }))
}

/** Chooses a file on the restore page, up to the preview or an error. */
export async function chooseBackup(page: Page, file: SavedFile): Promise<void> {
  await openScreen(page, '/backup/restore')
  await page.locator('input[type=file]').setInputFiles(file)
}

/**
 * Returns a function that tells what the app copied last. Headless Chrome has a clipboard of its
 * own. WebKit may use the one of this computer, so there the call is only recorded.
 */
export async function watchClipboard(page: Page, browserName: string): Promise<() => Promise<string>> {
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    return () => page.evaluate(() => navigator.clipboard.readText())
  }
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => void Object.assign(window, { copiedText: text })
  })
  return () => page.evaluate(() => (window as unknown as { copiedText: string }).copiedText)
}

/** Pastes into a field: with the keyboard in Chrome, with an equal event in WebKit. */
export async function paste(field: Locator, text: string, browserName: string): Promise<void> {
  const page = field.page()
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.evaluate((value) => navigator.clipboard.writeText(value), text)
    await field.press('ControlOrMeta+V')
    return
  }
  await field.evaluate((element: HTMLInputElement, value) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    element.focus()
    const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true })
    if (element.dispatchEvent(event)) document.execCommand('insertText', false, value)
  }, text)
}

export interface LedgerDump {
  items: Record<string, unknown>[]
  photos: { id: string; sha256: string; stored: string | null; thumbnail: boolean }[]
}

/** Everything the device stores about the ledger, with the digests of the actual image bytes. */
export async function dumpLedger(page: Page): Promise<LedgerDump> {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('lacefolio')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const readAll = (store: string) =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const request = database.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result as Record<string, unknown>[])
        request.onerror = () => reject(request.error)
      })
    const items = await readAll('items')
    const metas = await readAll('photos')
    const files = new Map((await readAll('photoFiles')).map((file) => [file.id, file.bytes as ArrayBuffer]))
    const thumbnails = new Set((await readAll('thumbnails')).map((file) => file.id))
    database.close()
    const photos = []
    for (const meta of metas) {
      const bytes = files.get(meta.id)
      const digest = bytes ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)) : null
      photos.push({
        id: String(meta.id),
        sha256: String(meta.sha256),
        stored: digest ? [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') : null,
        thumbnail: thumbnails.has(meta.id),
      })
    }
    return { items, photos }
  })
}

/** Records without the counters that describe a device rather than a purchase. */
export function financialData(dump: LedgerDump): Record<string, unknown>[] {
  return dump.items
    .map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => !['revision', 'createdRevision'].includes(key))))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)))
}

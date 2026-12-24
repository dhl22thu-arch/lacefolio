import type { Locator, Page } from '@playwright/test'
import { card, dialog, openScreen } from './support/actions'
import { collection, demanding, LONG_NAME, LONG_SHOP_URL, OVERPAID_NAME, photos } from './support/collection'
import { findCutPlaceholders, findOverflow, findSmallTargets, findUnnamed } from './support/inspect'
import { seedLedger } from './support/seed'
import { expect, test } from './support/test'

/** Fills the ledger with extreme records and returns the pages of the two longest names. */
async function seedDemandingLedger(page: Page) {
  const items = demanding()
  await seedLedger(page, items, photos)
  const pageOf = (name: string, lifecycle = 'PLANNED') =>
    `/items/${items.find((item) => item.name === name && item.lifecycle === lifecycle)?.id ?? ''}`
  return { longPage: pageOf(LONG_NAME), overpaidPage: pageOf(OVERPAID_NAME), wishPage: pageOf(LONG_NAME, 'WISHLIST') }
}

type DemandingPages = Awaited<ReturnType<typeof seedDemandingLedger>>

/** Calls `check` on every page, sheet and dialog of the app. */
async function eachScreen(
  page: Page,
  { longPage, overpaidPage, wishPage }: DemandingPages,
  check: (name: string) => Promise<void>,
): Promise<void> {
  const visit = async (path: string, heading: string) => {
    await openScreen(page, path)
    await expect(page.getByRole('heading', { name: heading, level: 1, exact: true })).toBeVisible()
    await check(path)
  }
  /** Checks what the buttons open one after the other, then closes it. */
  const open = async (...steps: [button: Locator, title: string][]) => {
    let title = ''
    for (const [button, nextTitle] of steps) {
      title = nextTitle
      await button.click()
      await expect(dialog(page, title)).toBeVisible()
      await check(title)
    }
    await dialog(page, title).getByRole('button', { name: '关闭' }).click()
    await expect(dialog(page, title)).toBeHidden()
  }
  await visit('/', '定尾计划')
  await page.getByText('时间线').click()
  await check('timeline')
  await open([page.getByRole('button', { name: /筛选/ }), '排序与筛选'])
  await page.getByText('列表', { exact: true }).click()
  await visit('/wishlist', '心愿单')
  const restock = page.getByRole('combobox', { name: '再贩计划' })
  await restock.selectOption({ label: '暂无再贩计划' })
  await check('filtered wishlist')
  await restock.selectOption({ label: '全部' })
  await visit('/wardrobe', '我的衣橱')
  for (const [path, title] of [
    ['/totals/month-due', '本月待补尾款'],
    ['/totals/overdue', '已逾期金额'],
    ['/totals/deposit-paid', '已付定金'],
  ] as const) {
    await visit(path, title)
  }
  await visit(wishPage, '裙子详情')
  await visit(longPage, '裙子详情')
  await open([page.getByRole('button', { name: '记录定金' }).first(), '记录付款'])
  await visit(overpaidPage, '裙子详情')
  const payment = page.getByRole('button', { name: /定金付款/ })
  await open([page.getByRole('button', { name: '查看第 1 张照片' }), '查看照片'])
  await open([page.getByRole('button', { name: '转移' }), '转移多付金额'])
  await open([payment, '流水详情'], [page.getByRole('button', { name: '记录退款' }), '记录退款'])
  await open([payment, '流水详情'], [page.getByRole('button', { name: /更正金额/ }), '更正记录'])
  await open([page.getByRole('button', { name: '确认收货' }), '确认收货'])
  await visit('/new/plan', '新的定尾计划')
  await visit('/new/wish', '添加心愿')
  await page.getByRole('button', { name: /更多资料/ }).click()
  await check('complete form for a wish')
  await visit('/new/wardrobe', '添加到衣橱')
  await visit(`${longPage}/edit`, '编辑')
  const shopLink = page.getByLabel('店家链接')
  await shopLink.fill(`${LONG_SHOP_URL} ${LONG_SHOP_URL}2`)
  await expect(page.getByRole('button', { name: /taobao\.com/ })).toHaveCount(2)
  await check('form with two shop links')
  await shopLink.fill('没有网址')
  await shopLink.blur()
  await expect(shopLink).toHaveAttribute('aria-invalid', 'true')
  await check('form with a wrong shop link')
  await page.getByRole('button', { name: '添加费用' }).click()
  await check('form with a fee')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await check('alert')
  await page.getByRole('button', { name: '放弃更改' }).click()
  await visit('/settings', '设置')
  await visit('/backup', '备份中心')
  await page.getByRole('region', { name: '完整备份' }).getByRole('button', { name: '生成备份' }).click()
  await expect(page.getByText('已生成', { exact: true })).toBeVisible()
  await check('generated backup')
  await visit('/backup/restore', '从备份恢复')
  await visit('/help', '使用说明')
}

for (const width of [375, 390, 393, 402, 430]) {
  test(`shows long names and the largest amounts completely at ${width}px`, async ({ app }) => {
    await app.setViewportSize({ width, height: width === 375 ? 667 : 852 })
    const pages = await seedDemandingLedger(app)
    const problems: string[] = []
    await eachScreen(app, pages, async (name) => {
      const found = [...(await findOverflow(app)), ...(await findCutPlaceholders(app))]
      problems.push(...found.map((problem) => `${name}: ${problem}`))
    })
    expect(problems).toEqual([])
  })
}

test('stays complete with the largest supported text size', async ({ app }) => {
  await app.setViewportSize({ width: 375, height: 667 })
  const pages = await seedDemandingLedger(app)
  await app.evaluate(() => (document.documentElement.style.fontSize = '20.8px'))
  const problems: string[] = []
  await eachScreen(app, pages, async (name) => {
    problems.push(...(await findOverflow(app)).map((problem) => `${name}: ${problem}`))
  })
  expect(problems).toEqual([])
})

test('has large touch targets and names for every control', async ({ app }) => {
  const pages = await seedDemandingLedger(app)
  const problems = new Set<string>()
  await eachScreen(app, pages, async (name) => {
    for (const problem of await findSmallTargets(app)) problems.add(`${name}: ${problem}`)
    for (const problem of await findUnnamed(app)) problems.add(`${name}: unnamed ${problem}`)
  })
  expect([...problems]).toEqual([])
})

test('keeps the payment sheet above the keyboard', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  await card(app, '星屑温室').getByRole('button', { name: '记录尾款' }).click()
  const sheet = dialog(app, '记录付款')
  await sheet.getByLabel('实付尾款').focus()
  // Playwright has no on-screen keyboard, so the visual viewport is reduced the way iOS does it.
  const keyboard = 336
  await app.evaluate((height) => {
    const viewport = window.visualViewport as VisualViewport
    Object.defineProperty(viewport, 'height', { value: window.innerHeight - height, configurable: true })
    viewport.dispatchEvent(new Event('resize'))
  }, keyboard)
  const save = sheet.getByRole('button', { name: '保存付款记录' })
  await save.scrollIntoViewIfNeeded()
  await expect.poll(async () => ((await save.boundingBox())?.y ?? 0) + 40).toBeLessThan(852 - keyboard)
  const title = await sheet.getByRole('heading', { name: '记录付款' }).boundingBox()
  expect(title?.y).toBeGreaterThanOrEqual(0)
  await expect(app.locator('html')).toHaveAttribute('data-keyboard')
  // iOS sometimes keeps reporting the smaller size after the keyboard has gone.
  await sheet.getByLabel('实付尾款').blur()
  await expect(app.locator('html')).not.toHaveAttribute('data-keyboard')
})

test('follows the system theme and an explicit choice, from the first frame', async ({ app }) => {
  const background = () => app.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const light = await background()
  await app.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(background).not.toBe(light)
  const dark = await background()
  await openScreen(app, '/settings')
  await app.getByText('浅色', { exact: true }).click()
  await expect.poll(background).toBe(light)
  await expect(app.locator('meta[name=theme-color]').first()).toHaveAttribute('content', '#f8f3ec')

  // The system is dark and the choice is light, so a late theme would show up as a dark frame.
  // Animation frames only run once the page is really drawn, which makes them the right witness.
  await app.addInitScript(() => {
    const drawn = new Set<string>()
    const record = () => {
      if (document.body) drawn.add(getComputedStyle(document.body).backgroundColor)
      requestAnimationFrame(record)
    }
    requestAnimationFrame(record)
    Object.assign(window, { drawnBackgrounds: drawn })
  })
  await app.reload()
  await expect(app.getByRole('heading', { name: '设置', level: 1 })).toBeVisible()
  const drawn = await app.evaluate(() => [...(window as unknown as { drawnBackgrounds: Set<string> }).drawnBackgrounds])
  expect(drawn).toEqual([light])

  await app.getByText('深色', { exact: true }).click()
  await expect.poll(background).toBe(dark)
})

test('moves focus into sheets and back, and closes them with Escape', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  const button = card(app, '星屑温室').getByRole('button', { name: '记录尾款' })
  await button.focus()
  await app.keyboard.press('Enter')
  const sheet = dialog(app, '记录付款')
  await expect(sheet).toBeVisible()
  expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true)
  await app.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  await expect(button).toBeFocused()
})

test('returns the focus after a click as well, without drawing a focus ring', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  const outline = (element: Locator) => element.evaluate((node) => getComputedStyle(node).outlineStyle)
  /**
   * Safari does not focus tapped or clicked buttons, so the app has to know where the focus belongs.
   * Clicks carry exactly the keys a test sets. Taps in WebKit on Windows do not, and now and then
   * they behaved as if Shift or Ctrl were held, which opens links in a new tab.
   */
  const openAndClose = async (opener: Locator, opened: Locator, closeLabel: string) => {
    await opener.click()
    await expect(opened).toBeVisible()
    expect(await opened.evaluate((element) => element.contains(document.activeElement))).toBe(true)
    expect(await outline(app.locator(':focus'))).toBe('none')
    await opened.getByRole('button', { name: closeLabel }).click()
    await expect(opened).toBeHidden()
    await expect(opener).toBeFocused()
    expect(await outline(opener)).toBe('none')
  }
  await openAndClose(card(app, '星屑温室').getByRole('button', { name: '记录尾款' }), dialog(app, '记录付款'), '关闭')
  await card(app, '星屑温室').getByRole('link').click()
  await openAndClose(app.getByRole('button', { name: '查看第 1 张照片' }), dialog(app, '查看照片'), '关闭')
  await openAndClose(app.getByRole('button', { name: '取消订单' }), app.getByRole('alertdialog'), '保留订单')
})

import type { Page } from '@playwright/test'
import { card, dialog } from './support/actions'
import { collection, photos, plan } from './support/collection'
import { seedLedger } from './support/seed'
import { expect, test } from './support/test'

/** The other tests run with reduced motion; these cover the animated page and sheet changes. */
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

/** Notes how every page transition went. A skipped one would prove nothing. */
async function watchTransitions(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const outcomes: string[] = []
    const start = document.startViewTransition.bind(document)
    document.startViewTransition = (update) => {
      const transition = start(update)
      transition.ready.then(
        () => outcomes.push('animated'),
        (error) => outcomes.push(String(error)),
      )
      return transition
    }
    Object.assign(window, { outcomes })
  })
  return () => page.evaluate(() => (window as unknown as { outcomes: string[] }).outcomes)
}

/** Waits for a page and for the end of the animation that brings it in. */
async function arrive(page: Page, title: string): Promise<void> {
  await expect(page.getByRole('heading', { name: title, level: 1, exact: true })).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-transition')
}

const scrolls = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)

test('moves between pages with transitions and returns to the previous scroll position', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  await expect(card(app, '胡桃夹子舞会')).toBeVisible()
  await card(app, '胡桃夹子舞会').getByRole('link').scrollIntoViewIfNeeded()
  const position = await app.evaluate(() => window.scrollY)
  expect(position).toBeGreaterThan(400)
  await card(app, '胡桃夹子舞会').getByRole('link').click()
  await expect(app.getByRole('heading', { name: '裙子详情' })).toBeVisible()
  await app.getByRole('link', { name: '编辑' }).click()
  await expect(app.getByRole('heading', { name: '编辑' })).toBeVisible()
  await app.getByRole('button', { name: '取消', exact: true }).click()
  await expect(app.getByRole('heading', { name: '裙子详情' })).toBeVisible()
  await app.getByRole('button', { name: '返回' }).click()
  await expect(app.getByRole('heading', { name: '定尾计划', level: 1 })).toBeVisible()
  await expect.poll(() => app.evaluate(() => window.scrollY)).toBe(position)

  await app.getByRole('link', { name: '我的衣橱' }).click()
  await app.getByRole('link', { name: '心愿单' }).click()
  await app.getByRole('link', { name: '定尾计划' }).click()
  await expect(card(app, '胡桃夹子舞会')).toBeVisible()
  await expect(app.locator('html')).not.toHaveAttribute('data-transition')
})

// WebKit crashes when the scrollbar of a page appears during a transition. The next two tests cover
// both ways to get there: a longer page, and a dialog that closes and lets the page scroll again.
test('changes from pages that fit on the screen to pages that scroll', async ({ app }) => {
  await seedLedger(app, [plan({ name: '白鸽信笺', lifecycle: 'WISHLIST', hasPaymentPlan: false, notes: '备注\n'.repeat(12) })])
  const outcomes = await watchTransitions(app)
  expect(await scrolls(app)).toBe(false)
  await app.getByRole('link', { name: '添加第一条计划' }).click()
  await arrive(app, '新的定尾计划')
  expect(await scrolls(app)).toBe(true)
  await app.getByRole('button', { name: '取消', exact: true }).click()
  await arrive(app, '定尾计划')

  await app.getByRole('link', { name: '心愿单' }).click()
  await arrive(app, '心愿单')
  expect(await scrolls(app)).toBe(false)
  await card(app, '白鸽信笺').getByRole('link').click()
  await arrive(app, '裙子详情')
  expect(await scrolls(app)).toBe(true)
  await app.getByRole('button', { name: '返回' }).click()
  await arrive(app, '心愿单')
  await app.getByRole('link', { name: '设置' }).click()
  await arrive(app, '设置')
  expect(await scrolls(app)).toBe(true)
  expect(await outcomes()).toEqual(Array(6).fill('animated'))
})

test('changes pages while a dialog is still closing', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  const outcomes = await watchTransitions(app)
  await card(app, '胡桃夹子舞会').getByRole('link').click()
  await arrive(app, '裙子详情')
  await app.getByRole('link', { name: '编辑' }).click()
  await arrive(app, '编辑')
  await app.getByLabel('裙名').fill('另一个名字')
  await app.getByRole('button', { name: '取消', exact: true }).click()
  const question = app.getByRole('alertdialog')
  await expect(question).toBeVisible()
  // The page behind a dialog must not scroll.
  await expect(app.locator('html')).toHaveCSS('overflow-y', 'hidden')
  await question.getByRole('button', { name: '放弃更改' }).click()
  await arrive(app, '裙子详情')
  await expect(app.getByRole('heading', { name: '胡桃夹子舞会' })).toBeVisible()
  await expect(app.locator('html')).toHaveCSS('overflow-y', 'scroll')

  const button = app.getByRole('button', { name: '删除记录' })
  await button.scrollIntoViewIfNeeded()
  expect(await app.evaluate(() => window.scrollY)).toBeGreaterThan(200)
  const bar = app.locator('[data-page-title]')
  const place = await bar.boundingBox()
  await button.click()
  await expect(question).toBeVisible()
  // The title bar stays where it is behind the dialog.
  expect(await bar.boundingBox()).toEqual(place)
  await question.getByRole('button', { name: '删除', exact: true }).click()
  await arrive(app, '定尾计划')
  await expect(card(app, '胡桃夹子舞会')).toHaveCount(0)
  expect(await outcomes()).toEqual(Array(4).fill('animated'))
})

test('slides a sheet up from the lower edge over a page that is dimmed completely', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  const screenHeight = app.viewportSize()?.height ?? 0
  const button = card(app, '星屑温室').getByRole('button', { name: '记录尾款' })
  await button.scrollIntoViewIfNeeded()
  const frames = await button.evaluate(async (element) => {
    const pagePosition = window.scrollY
    ;(element as HTMLElement).click()
    // The sheet has been opened after the current task. Its animation is then paused and stepped
    // through, so that the result does not depend on the speed of the computer.
    await new Promise((resolve) => setTimeout(resolve))
    const animations = document.getAnimations()
    for (const animation of animations) animation.pause()
    const frames: { panelTop: number; dimmed: string; pageMoved: number }[] = []
    for (const time of [0, 40, 80, 160, 320]) {
      for (const animation of animations) animation.currentTime = time
      // WebKit scrolls to a newly focused element only with the next frame.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const panel = document.querySelector('dialog[open] .sheet__panel')?.getBoundingClientRect()
      const scrim = document.querySelector('dialog[open] .sheet__scrim')?.getBoundingClientRect()
      frames.push({ panelTop: panel?.top ?? NaN, dimmed: `${scrim?.top} to ${scrim?.bottom}`, pageMoved: window.scrollY - pagePosition })
    }
    return frames
  })
  const tops = frames.map((frame) => frame.panelTop)
  expect(tops[0]).toBeGreaterThanOrEqual(screenHeight)
  expect(tops.at(-1)).toBeLessThan(screenHeight * 0.75)
  // Every step moves the sheet further up.
  expect(tops.every((top, step) => step === 0 || top < (tops[step - 1] as number))).toBe(true)
  expect(frames.map((frame) => frame.dimmed)).toEqual(frames.map(() => `0 to ${screenHeight}`))
  expect(frames.map((frame) => frame.pageMoved)).toEqual(frames.map(() => 0))
})

test('keeps the content of a sheet still while it slides away after saving', async ({ app }) => {
  await seedLedger(app, collection(), photos)
  await card(app, '星屑温室').getByRole('button', { name: '记录尾款' }).click()
  const sheet = dialog(app, '记录付款')
  await expect(sheet.getByLabel('实付尾款')).toHaveValue('698')
  const seen = await app.evaluate(async () => {
    const open = document.querySelector('dialog[open]') as HTMLDialogElement
    const values = new Set<string>()
    const record = () => {
      const input = open.querySelector<HTMLInputElement>('input[inputmode=decimal]')
      if (input) values.add(`${input.value}|${open.querySelector('.field-error')?.textContent ?? ''}|${open.querySelector('.result')?.textContent ?? ''}`)
    }
    record()
    open.querySelector<HTMLButtonElement>('button[type=submit]')?.click()
    const start = performance.now()
    while (open.open && performance.now() - start < 3000) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      record()
    }
    return [...values]
  })
  expect(seen).toEqual(['698||保存后，尾款付清，这条记录没有其他待付款项。'])
  await expect(app.getByText('已记录尾款')).toBeVisible()
})

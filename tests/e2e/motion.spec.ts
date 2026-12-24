import { card, dialog } from './support/actions'
import { collection, photos } from './support/collection'
import { seedLedger } from './support/seed'
import { expect, test } from './support/test'

/** The other tests run with reduced motion; these cover the animated page and sheet changes. */
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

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

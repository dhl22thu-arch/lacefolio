import { test as base, expect, type Page } from '@playwright/test'
import { StaticServer } from './staticServer'

interface Fixtures {
  /** The app, freshly opened with an empty ledger. */
  app: Page
  /** Opens the app on another "device": its own storage, nothing shared. */
  newDevice: () => Promise<Page>
}

/** Script errors, blocked requests and Vue warnings fail a test even if everything looked right. */
function watchForProblems(page: Page, problems: string[]): void {
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text())
  })
}

export async function openApp(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await expect(page.getByRole('heading', { name: '定尾计划', level: 1 })).toBeVisible()
}

export const test = base.extend<Fixtures, { server: StaticServer }>({
  server: [
    async ({}, use) => {
      const server = new StaticServer()
      await server.start()
      await use(server)
      await server.stop()
    },
    { scope: 'worker' },
  ],
  app: async ({ page, server }, use) => {
    const problems: string[] = []
    watchForProblems(page, problems)
    await openApp(page, server.url)
    await use(page)
    expect(problems).toEqual([])
  },
  newDevice: async ({ browser, server }, use) => {
    const problems: string[] = []
    const pages: Page[] = []
    await use(async () => {
      const page = await (await browser.newContext()).newPage()
      pages.push(page)
      watchForProblems(page, problems)
      await openApp(page, server.url)
      return page
    })
    for (const page of pages) await page.context().close()
    expect(problems).toEqual([])
  },
})

export { expect }

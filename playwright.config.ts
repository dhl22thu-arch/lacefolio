import { defineConfig, type PlaywrightTestProject } from '@playwright/test'

/**
 * Browser tests run against the production build in `dist`, served from a project subpath the way
 * GitHub Pages does it. They simulate an iPhone-sized screen; they do not replace the checklist
 * for a real device.
 *
 * PW_CHANNEL=msedge  use Edge instead of an installed Chrome
 * PW_WEBKIT=1        also run in Playwright's WebKit (needs `npx playwright install webkit`)
 */
const projects: PlaywrightTestProject[] = [
  { name: 'chrome', use: { browserName: 'chromium', channel: process.env.PW_CHANNEL ?? 'chrome' } },
]
if (process.env.PW_WEBKIT) projects.push({ name: 'webkit', use: { browserName: 'webkit' } })

export default defineConfig({
  testDir: 'tests/e2e',
  tsconfig: './tsconfig.node.json',
  fullyParallel: true,
  timeout: 40_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  projects,
  use: {
    // Generous, because other programs may keep the computer busy during a run.
    actionTimeout: 12_000,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    acceptDownloads: true,
    contextOptions: { reducedMotion: 'reduce' },
  },
})

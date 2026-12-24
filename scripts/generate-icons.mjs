/**
 * Renders the PNG icons from public/icons/icon.svg with an installed Chrome or Edge.
 * Usage: npm run icons            (set PW_CHANNEL=msedge to use Edge)
 */
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const folder = new URL('../public/icons/', import.meta.url)
const rounded = await readFile(new URL('icon.svg', folder), 'utf8')
// iOS and Android cut the shape themselves, so these icons must fill the whole square.
const fullBleed = rounded.replace('rx="114"', 'rx="0"')
if (fullBleed === rounded) throw new Error('The corner radius in icon.svg has changed; update this script.')

const ICONS = [
  { name: 'icon-192.png', size: 192, svg: rounded },
  { name: 'icon-512.png', size: 512, svg: rounded },
  { name: 'icon-maskable-512.png', size: 512, svg: fullBleed },
  { name: 'apple-touch-icon.png', size: 180, svg: fullBleed },
]

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' })
try {
  for (const { name, size, svg } of ICONS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
    await writeFile(new URL(name, folder), await page.screenshot({ omitBackground: true }))
    await page.close()
    console.log(`${name} (${size} × ${size})`)
  }
} finally {
  await browser.close()
}

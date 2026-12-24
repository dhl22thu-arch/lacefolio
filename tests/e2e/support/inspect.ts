import type { Page } from '@playwright/test'

/** Measurements inside the page. Each returns readable descriptions of what is wrong. */

/** Positions are only meaningful once sheets and pages have stopped moving. */
async function settle(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().length === 0)
}

/** Amounts must be completely visible and nothing may make the page wider than the screen. */
export async function findOverflow(page: Page): Promise<string[]> {
  // Mobile browsers zoom out when a page is too wide, which also changes `innerWidth`. Only the
  // configured size is a reliable reference.
  const screenWidth = page.viewportSize()?.width ?? 0
  await settle(page)
  return page.evaluate((width) => {
    const problems: string[] = []
    const root = document.documentElement
    if (window.innerWidth !== width) problems.push(`page was zoomed out to ${window.innerWidth}px`)
    if (root.scrollWidth > width) problems.push(`page is ${root.scrollWidth}px wide on a ${width}px screen`)
    const scope = document.querySelector('dialog[open]') ?? document.querySelector('main') ?? document.body
    for (const element of scope.querySelectorAll<HTMLElement>('.money, button, input, select, textarea, h1, h2, h3, p, dt, dd')) {
      const rect = element.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0 || element.closest('.sr-only')) continue
      const name = `${element.className || element.tagName} "${(element.textContent ?? '').trim().slice(0, 40)}"`
      // Horizontally scrolling strips are allowed to continue outside the screen.
      let scroller: HTMLElement | null = element.parentElement
      while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement
      if (scroller && scroller !== document.body && scroller !== root && scroller.scrollWidth > scroller.clientWidth + 1) continue
      if (rect.left < -0.5 || rect.right > width + 0.5) problems.push(`${name} leaves the screen`)
      if (!element.classList.contains('money')) continue
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(parent)
        const clip = parent.getBoundingClientRect()
        const cutX = overflowX !== 'visible' && (rect.left < clip.left - 0.5 || rect.right > clip.right + 0.5)
        const cutY = overflowY === 'hidden' && (rect.top < clip.top - 0.5 || rect.bottom > clip.bottom + 0.5)
        if (cutX || cutY) problems.push(`${name} is cut off by ${parent.className}`)
      }
    }
    // One element that is too wide usually moves many others; the first few are enough to find it.
    return problems.slice(0, 6)
  }, screenWidth)
}

/** Placeholders explain what to enter, so at the usual text size they must fit into their field. */
export async function findCutPlaceholders(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D
    const problems: string[] = []
    for (const input of document.querySelectorAll('input')) {
      if (input.placeholder === '' || !input.checkVisibility()) continue
      const { font, paddingLeft, paddingRight } = getComputedStyle(input)
      context.font = font
      const needed = context.measureText(input.placeholder).width
      const room = input.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight)
      if (needed > room + 0.5) problems.push(`"${input.placeholder}" needs ${Math.ceil(needed)}px but has ${Math.floor(room)}px`)
    }
    return problems
  })
}

/** Controls must react within a 44 × 44px area, and focused fields must not trigger the iOS zoom. */
export async function findSmallTargets(page: Page): Promise<string[]> {
  await settle(page)
  return page.evaluate(() => {
    const problems: string[] = []
    const scope = document.querySelector('dialog[open]') ?? document.body
    const size = 44
    // Where two areas meet, rounding to whole pixels may move the border a little to one side.
    const minimumReach = size / 2 - 2
    for (const element of scope.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary')) {
      if (element.matches(':disabled') || element.closest('[inert]') || !element.checkVisibility()) continue
      if (element.matches('input, select, textarea') && Number.parseFloat(getComputedStyle(element).fontSize) < 16) {
        problems.push(`text in ${element.id || element.className} is smaller than 16px`)
      }
      // Hidden native inputs are operated through their label.
      const target = element.matches('.sr-only') ? element.closest('label') : element
      // Links inside a sentence follow the text and are exempt.
      if (!target || getComputedStyle(target).display === 'inline') continue
      target.scrollIntoView({ block: 'center', behavior: 'instant' })
      const rect = target.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      const x = rect.left + rect.width / 2
      const y = rect.top + rect.height / 2
      const hits = (dx: number, dy: number) => {
        const found = document.elementFromPoint(x + dx, y + dy)
        return found !== null && (target.contains(found) || found.closest('label')?.contains(target) === true)
      }
      /** Pixels in one direction, counted from the centre, that still belong to the control. */
      const reach = (dx: number, dy: number) => {
        let distance = 0
        while (distance < size && hits(dx * (distance + 1), dy * (distance + 1))) distance++
        return distance
      }
      const [left, right, up, down] = [reach(-1, 0), reach(1, 0), reach(0, -1), reach(0, 1)]
      // The centre itself is one more pixel.
      const isLargeEnough = left + right + 1 >= size && up + down + 1 >= size && Math.min(left, right, up, down) >= minimumReach
      if (!hits(0, 0) || !isLargeEnough) {
        const label = target.getAttribute('aria-label') ?? target.textContent ?? ''
        problems.push(`${target.className || target.tagName} "${label.trim().slice(0, 24)}" ${Math.round(rect.width)}×${Math.round(rect.height)} reacts ${left} left, ${right} right, ${up} up, ${down} down`)
      }
    }
    window.scrollTo(0, 0)
    return problems
  })
}

/** Roles that need a name in the accessibility tree but do not have one. */
export async function findUnnamed(page: Page): Promise<string[]> {
  const tree = await page.locator('body').ariaSnapshot()
  return tree
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^- (button|link|textbox|combobox|switch|checkbox|radio|img|dialog|alertdialog|navigation)(:|\s\[|$)/.test(line))
}

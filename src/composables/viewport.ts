/**
 * Keeps layout variables in step with things CSS cannot see on iOS: the on-screen keyboard,
 * which covers fixed elements, and the system text size.
 */
export function trackViewport(): void {
  const root = document.documentElement
  const viewport = window.visualViewport

  const updateKeyboard = () => {
    if (!viewport) return
    const covered = Math.round(window.innerHeight - viewport.height - viewport.offsetTop)
    // Without a focused field there is no keyboard, even if iOS still reports the old size.
    const typing = document.activeElement?.matches('input, select, textarea') ?? false
    // Smaller differences come from browser toolbars; zoomed pages are not covered by a keyboard.
    const inset = !typing || viewport.scale > 1.01 || covered < 120 ? 0 : covered
    root.style.setProperty('--keyboard-inset', `${inset}px`)
    root.toggleAttribute('data-keyboard', inset > 0)
  }
  viewport?.addEventListener('resize', updateKeyboard)
  viewport?.addEventListener('scroll', updateKeyboard)
  document.addEventListener('focusin', updateKeyboard)
  // Moving to the next field also fires this, so wait until the new one has the focus.
  document.addEventListener('focusout', () => setTimeout(updateKeyboard, 100))

  applyTextSize()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') applyTextSize()
  })
}

/** Follows Dynamic Type within a range the layouts are tested for. */
function applyTextSize(): void {
  if (navigator.maxTouchPoints < 2 || !CSS.supports('font', '-apple-system-body')) return
  const probe = document.createElement('span')
  probe.style.font = '-apple-system-body'
  probe.style.position = 'absolute'
  document.body.append(probe)
  const size = Number.parseFloat(getComputedStyle(probe).fontSize)
  probe.remove()
  // The iOS default for body text is 17px.
  const scale = Math.min(1.3, Math.max(0.9, size / 17))
  document.documentElement.style.fontSize = `${(16 * scale).toFixed(2)}px`
}

export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function isAppleMobile(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

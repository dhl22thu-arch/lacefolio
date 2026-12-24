/**
 * Handing files to the system. The outcomes deliberately say nothing about delivery: a resolved
 * share only means that the share sheet was closed after choosing something.
 */

export type ShareOutcome = 'SHARED' | 'CANCELLED' | 'BLOCKED' | 'FAILED'

type ShareNavigator = Partial<Pick<Navigator, 'share' | 'canShare'>>

/** Asks the browser about this exact file; support depends on type and size. */
export function canShareFile(file: File, target: ShareNavigator = navigator): boolean {
  if (typeof target.share !== 'function' || typeof target.canShare !== 'function') return false
  try {
    return target.canShare({ files: [file] })
  } catch {
    return false
  }
}

/**
 * Opens the share sheet. Call it directly from a tap with a finished file: browsers only accept
 * it while the tap is fresh, so nothing may be awaited before.
 */
export async function shareFile(file: File, target: ShareNavigator = navigator): Promise<ShareOutcome> {
  if (typeof target.share !== 'function') return 'BLOCKED'
  try {
    await target.share({ files: [file] })
    return 'SHARED'
  } catch (error) {
    const name = error instanceof Error || error instanceof DOMException ? error.name : ''
    if (name === 'AbortError') return 'CANCELLED'
    return name === 'NotAllowedError' ? 'BLOCKED' : 'FAILED'
  }
}

/** Starts a regular download. Browsers do not report whether it was completed. */
export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.rel = 'noopener'
  document.body.append(link)
  link.click()
  link.remove()
  // iOS reads the address only after its own dialog, so it has to stay valid for a while.
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60 * 1000)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

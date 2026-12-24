import { onBeforeUnmount, onMounted, ref, watch, type ShallowRef } from 'vue'
import { prefersReducedMotion } from './viewport'

export const DIALOG_CLOSE_DURATION = 300

/**
 * Drives a native <dialog> with enter and leave transitions. The element provides the focus trap
 * and the inert background; this adds the timing for the animation and returns the focus.
 */
export function useModalDialog(
  dialog: Readonly<ShallowRef<HTMLDialogElement | null>>,
  isOpen: () => boolean,
  onDismiss: () => void,
) {
  /** Content stays rendered until the leave transition is over. */
  const rendered = ref(false)
  const visible = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastTapped: HTMLElement | null = null
  let opener: HTMLElement | null = null

  function rememberTapped(event: MouseEvent): void {
    lastTapped = event.target instanceof Element ? event.target.closest<HTMLElement>('a, button') : null
  }

  function show(): void {
    clearTimeout(timer)
    const element = dialog.value
    if (!element) return
    rendered.value = true
    if (!element.open) {
      opener = lastTapped
      element.showModal()
    }
    // Reading the layout commits the hidden position, so the transition has a starting point.
    void element.offsetHeight
    visible.value = true
  }

  function hide(): void {
    visible.value = false
    clearTimeout(timer)
    timer = setTimeout(
      () => {
        dialog.value?.close()
        returnFocus()
        rendered.value = false
      },
      prefersReducedMotion() ? 0 : DIALOG_CLOSE_DURATION,
    )
  }

  /**
   * Browsers return the focus to the element that had it before. Safari does not focus a tapped
   * button, so there the focus, and with it the VoiceOver cursor, would be lost.
   */
  function returnFocus(): void {
    const focused = document.activeElement
    const isLost = !focused || focused === document.body || dialog.value?.contains(focused)
    if (isLost) opener?.focus({ preventScroll: true })
    opener = null
  }

  onMounted(() => {
    document.addEventListener('click', rememberTapped, { capture: true })
    // Some browsers close a dialog on a repeated Escape even though `cancel` was prevented.
    dialog.value?.addEventListener('close', () => {
      if (isOpen()) onDismiss()
    })
    watch(isOpen, (open) => (open ? show() : rendered.value && hide()), { immediate: true, flush: 'post' })
  })
  onBeforeUnmount(() => {
    document.removeEventListener('click', rememberTapped, { capture: true })
    clearTimeout(timer)
    dialog.value?.close()
  })

  return { rendered, visible }
}

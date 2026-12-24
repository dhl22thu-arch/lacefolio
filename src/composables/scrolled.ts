import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref } from 'vue'

/** True once the page has moved away from its top edge. Works for kept-alive pages as well. */
export function useScrolled(threshold = 10) {
  const scrolled = ref(false)
  const update = () => {
    scrolled.value = window.scrollY > threshold
  }
  const attach = () => {
    update()
    window.addEventListener('scroll', update, { passive: true })
  }
  const detach = () => window.removeEventListener('scroll', update)

  onMounted(attach)
  onActivated(attach)
  onDeactivated(detach)
  onBeforeUnmount(detach)
  return scrolled
}

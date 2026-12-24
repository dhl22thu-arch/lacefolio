<script setup lang="ts">
import { ref, useId, useTemplateRef } from 'vue'
import { useModalDialog } from '@/composables/modalDialog'
import AppIcon from './AppIcon.vue'

/** Bottom sheet in the style of iOS: floating card, grabber, swipe down to dismiss. */
const props = defineProps<{ open: boolean; title: string }>()
const emit = defineEmits<{ close: [] }>()

const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const { rendered, visible } = useModalDialog(
  dialog,
  () => props.open,
  () => emit('close'),
)
const titleId = useId()

const DISMISS_DISTANCE = 110
const DISMISS_SPEED = 0.6
const dragOffset = ref(0)
const dragging = ref(false)
let startY = 0
let startTime = 0

function startDrag(event: PointerEvent): void {
  if (event.target instanceof Element && event.target.closest('button')) return
  dragging.value = true
  startY = event.clientY
  startTime = event.timeStamp
  ;(event.currentTarget as Element).setPointerCapture(event.pointerId)
}

function drag(event: PointerEvent): void {
  if (dragging.value) dragOffset.value = Math.max(0, event.clientY - startY)
}

function endDrag(event: PointerEvent): void {
  if (!dragging.value) return
  dragging.value = false
  const speed = dragOffset.value / Math.max(1, event.timeStamp - startTime)
  if (dragOffset.value > DISMISS_DISTANCE || (speed > DISMISS_SPEED && dragOffset.value > 30)) emit('close')
  dragOffset.value = 0
}
</script>

<template>
  <dialog
    ref="dialog"
    class="sheet"
    :class="{ 'is-visible': visible, 'is-dragging': dragging }"
    :aria-labelledby="titleId"
    @cancel.prevent="emit('close')"
  >
    <div class="sheet__scrim" @click="emit('close')" />
    <section class="sheet__panel" :style="dragging ? { transform: `translateY(${dragOffset}px)` } : undefined">
      <header
        class="sheet__header"
        @pointerdown="startDrag"
        @pointermove="drag"
        @pointerup="endDrag"
        @pointercancel="endDrag"
      >
        <span class="sheet__grabber" aria-hidden="true" />
        <h2 :id="titleId" class="sheet__title" tabindex="-1" autofocus>{{ title }}</h2>
        <button type="button" class="sheet__close" aria-label="关闭" @click="emit('close')">
          <AppIcon name="close" :size="20" />
        </button>
      </header>
      <div class="sheet__body">
        <slot v-if="rendered" />
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.sheet {
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: 0;
  /* Not `hidden`: the title receives focus while the panel is still below the screen, and a
     scrollable dialog would jump there instead of letting the panel slide up. */
  overflow: clip;
  border: 0;
  background: none;
  color: var(--text);
}

.sheet::backdrop {
  background: none;
}

.sheet__scrim {
  position: absolute;
  inset: 0;
  background: var(--scrim);
  opacity: 0;
  transition: opacity var(--normal) ease;
}

.sheet__panel {
  position: absolute;
  right: 8px;
  bottom: calc(max(8px, var(--safe-bottom) - 14px) + var(--keyboard-inset));
  left: 8px;
  display: flex;
  flex-direction: column;
  max-width: 560px;
  max-height: calc(100dvh - var(--safe-top) - var(--keyboard-inset) - 28px);
  margin: 0 auto;
  border-radius: 32px;
  background: var(--elevated);
  box-shadow: var(--shadow-float);
  transform: translateY(calc(100% + 48px));
  transition:
    transform var(--normal) var(--ease),
    bottom 200ms ease;
}

.is-visible .sheet__scrim {
  opacity: 1;
}

.is-visible .sheet__panel {
  transform: none;
}

.is-dragging .sheet__panel {
  transition: none;
}

.sheet__header {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 14px 8px 22px;
  touch-action: none;
}

.sheet__grabber {
  position: absolute;
  top: 7px;
  left: 50%;
  width: 36px;
  height: 5px;
  margin-left: -18px;
  border-radius: 3px;
  background: var(--separator);
}

.sheet__title {
  font-size: 1.25rem;
  font-weight: 680;
}

.sheet__close {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--touch);
  height: var(--touch);
  border-radius: 50%;
  background: var(--neutral-soft);
  background-clip: content-box;
  padding: 5px;
  color: var(--text-2);
}

.sheet__body {
  overflow: hidden auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  padding: 8px 18px 20px;
}
</style>

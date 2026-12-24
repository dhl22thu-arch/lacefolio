<script setup lang="ts">
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'

const ui = useUiStore()
</script>

<template>
  <!-- The live region always exists; screen readers ignore regions that are added together with their text. -->
  <div class="toasts" role="status" aria-live="polite">
    <TransitionGroup name="toast">
      <p v-for="toast in ui.toasts" :key="toast.id" class="toast" :class="`toast--${toast.tone}`">
        <AppIcon v-if="toast.tone !== 'plain'" :name="toast.tone === 'success' ? 'checkCircle' : 'alert'" :size="20" />
        <span>{{ toast.message }}</span>
      </p>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  /* Below the bar, so that a message never covers the way back. */
  top: calc(var(--safe-top) + 64px);
  right: 16px;
  left: 16px;
  z-index: 60;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  gap: 8px;
  pointer-events: none;
}

.toast {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 480px;
  padding: 11px 18px 11px 14px;
  border: 0.5px solid var(--glass-edge);
  border-radius: 24px;
  background: var(--glass);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  backdrop-filter: blur(24px) saturate(180%);
  box-shadow: var(--shadow-float);
  font-size: var(--fs-sub);
  font-weight: 550;
}

.toast--plain {
  padding-left: 18px;
}

.toast--success > svg {
  color: var(--success);
}

.toast--danger > svg {
  color: var(--danger);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 240ms ease,
    transform 300ms var(--ease);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(-24px) scale(0.94);
}
</style>

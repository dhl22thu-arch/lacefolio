<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import type { IconName } from './icons'

export type Tone = 'danger' | 'warning' | 'success' | 'accent' | 'neutral'

/** Colour is never the only signal: every status has an icon and a text. */
defineProps<{ tone: Tone; icon: IconName; strong?: boolean }>()
</script>

<template>
  <span class="pill" :class="[`pill--${tone}`, { 'pill--strong': strong }]">
    <AppIcon :name="icon" :size="14" />
    <span><slot /></span>
  </span>
</template>

<style scoped>
.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 3px 9px 3px 7px;
  border-radius: var(--radius-pill);
  font-size: var(--fs-caption);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
}

.pill--danger {
  background: var(--danger-soft);
  color: var(--danger);
}

.pill--warning {
  background: var(--warning-soft);
  color: var(--warning);
}

.pill--success {
  background: var(--success-soft);
  color: var(--success);
}

.pill--accent {
  background: var(--accent-soft);
  color: var(--accent-text);
}

.pill--neutral {
  background: var(--neutral-soft);
  color: var(--text-2);
}

/* 7, 3 and 1 days left, today and overdue stand out more. */
.pill--strong {
  box-shadow: inset 0 0 0 1.5px currentColor;
}
</style>

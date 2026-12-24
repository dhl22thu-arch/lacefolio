<script setup lang="ts">
import { computed } from 'vue'

/** Payment progress between 0 and 1, or `null` while the cost is unknown. */
const props = defineProps<{ value: number | null }>()

/** Rounded down, so that 100% only appears when everything is paid. */
const percent = computed(() => (props.value === null ? null : Math.floor(props.value * 100)))
</script>

<template>
  <div
    class="progress"
    :class="{ 'progress--unknown': percent === null }"
    role="progressbar"
    aria-label="付款进度"
    :aria-valuenow="percent ?? undefined"
    :aria-valuetext="percent === null ? '总价待确认' : `已付 ${percent}%`"
    aria-valuemin="0"
    aria-valuemax="100"
  >
    <span v-if="percent" class="progress__fill" :style="{ width: `${percent}%` }" />
  </div>
</template>

<style scoped>
.progress {
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--sunken);
}

.progress__fill {
  display: block;
  min-width: 6px;
  height: 100%;
  border-radius: 3px;
  background: var(--accent);
  transition: width 420ms var(--ease);
}

.progress--unknown {
  background: repeating-linear-gradient(135deg, var(--sunken) 0 6px, var(--neutral-soft) 6px 12px);
}
</style>

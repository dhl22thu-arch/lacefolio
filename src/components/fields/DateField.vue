<script setup lang="ts">
import { computed, useId } from 'vue'
import { formatDate, isValidLocalDate, weekdayLabel } from '@/domain/dates'
import AppIcon from '../AppIcon.vue'
import FieldRow from './FieldRow.vue'

/**
 * Native date picker behind a Chinese label. The browser formats date fields in the language of
 * the device, so its own text is hidden and the picker keeps doing the work.
 */
const model = defineModel<string>({ required: true })
defineProps<{ label: string; error?: string; hint?: string; clearable?: boolean; max?: string }>()

const id = useId()
const text = computed(() =>
  isValidLocalDate(model.value) ? `${formatDate(model.value)} ${weekdayLabel(model.value)}` : '未设置',
)

/** Phones open the picker on tap by themselves; with a mouse only a small icon would do so. */
function openPicker(event: MouseEvent): void {
  if ((event as PointerEvent).pointerType !== 'mouse') return
  try {
    ;(event.target as HTMLInputElement).showPicker()
  } catch {
    // Already open or not supported; typing still works.
  }
}
</script>

<template>
  <FieldRow :id="id" :label="label" :error="error" :hint="hint">
    <span class="date">
      <span class="date__text" :class="{ 'is-empty': !model }" aria-hidden="true">{{ text }}</span>
      <input
        :id="id"
        v-model="model"
        class="date__input"
        type="date"
        min="1900-01-01"
        :max="max ?? '2999-12-31'"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error || hint ? `${id}-note` : undefined"
        @click="openPicker"
      />
    </span>
    <button v-if="clearable && model" type="button" class="date__clear" :aria-label="`清除${label}`" @click="model = ''">
      <AppIcon name="close" :size="16" />
    </button>
    <AppIcon v-else name="calendar" :size="20" class="date__icon" />
  </FieldRow>
</template>

<style scoped>
.date {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  min-height: var(--touch);
  border-radius: 8px;
}

.date:has(:focus-visible) {
  outline: 3px solid var(--accent);
}

.date__text {
  font-variant-numeric: tabular-nums;
}

.date__text.is-empty {
  color: var(--text-3);
}

.date__input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}

.date__clear {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--touch);
  height: var(--touch);
  margin-right: -12px;
  color: var(--text-2);
}

.date__icon {
  color: var(--text-3);
  pointer-events: none;
}
</style>

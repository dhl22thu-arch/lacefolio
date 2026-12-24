<script setup lang="ts" generic="Value extends string">
import { useId } from 'vue'
import AppIcon from '../AppIcon.vue'
import FieldRow from './FieldRow.vue'

const model = defineModel<Value>({ required: true })
defineProps<{ label: string; options: { value: Value; label: string }[]; hint?: string; disabled?: boolean }>()
const id = useId()
</script>

<template>
  <FieldRow :id="id" :label="label" :hint="hint">
    <span class="select">
      <select :id="id" v-model="model" class="select__input" :disabled="disabled" :aria-describedby="hint ? `${id}-note` : undefined">
        <option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
      </select>
      <AppIcon name="chevronDown" :size="18" class="select__icon" />
    </span>
  </FieldRow>
</template>

<style scoped>
.select {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}

.select__input {
  width: 100%;
  min-height: var(--touch);
  padding: 0 26px 0 0;
  border: 0;
  border-radius: 8px;
  background: none;
  appearance: none;
  text-overflow: ellipsis;
}

.select__input:disabled {
  opacity: 0.6;
}

/* The open list is drawn by the system and needs readable colours of its own on desktop. */
.select__input option {
  background: var(--surface);
  color: var(--text);
}

.select__icon {
  position: absolute;
  right: 0;
  color: var(--text-3);
  pointer-events: none;
}
</style>

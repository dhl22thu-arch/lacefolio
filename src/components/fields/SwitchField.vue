<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<boolean>({ required: true })
defineProps<{ label: string; hint?: string; disabled?: boolean }>()
const id = useId()
</script>

<template>
  <label class="switch" :class="{ 'is-disabled': disabled }">
    <span class="switch__text">
      <span :id="id">{{ label }}</span>
      <span v-if="hint" :id="`${id}-hint`" class="switch__hint">{{ hint }}</span>
    </span>
    <input
      v-model="model"
      type="checkbox"
      role="switch"
      class="switch__input"
      :disabled="disabled"
      :aria-labelledby="id"
      :aria-describedby="hint ? `${id}-hint` : undefined"
    />
  </label>
</template>

<style scoped>
.switch {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 50px;
  padding: 9px 16px;
  cursor: pointer;
}

.switch.is-disabled {
  cursor: default;
}

.switch__text {
  flex: 1;
  min-width: 0;
}

.switch__hint {
  display: block;
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-foot);
  line-height: 1.45;
}

.switch__input {
  position: relative;
  flex: none;
  width: 52px;
  height: 32px;
  border-radius: 16px;
  background: var(--track);
  appearance: none;
  cursor: inherit;
  transition: background-color 200ms ease;
}

.switch__input::after {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 28px;
  height: 28px;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 2px 6px rgba(40, 20, 26, 0.24);
  content: '';
  transition: transform 220ms var(--ease);
}

.switch__input:checked {
  background: var(--accent);
}

.switch__input:checked::after {
  transform: translateX(20px);
}

.switch__input:disabled {
  opacity: 0.5;
}
</style>

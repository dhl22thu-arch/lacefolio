<script setup lang="ts" generic="Value extends string">
import { useId } from 'vue'

/** iOS segmented control built from native radio buttons, so arrow keys and VoiceOver just work. */
defineProps<{
  modelValue: Value
  options: { value: Value; label: string }[]
  label: string
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: Value] }>()
const name = useId()
</script>

<template>
  <fieldset class="segmented" :disabled="disabled">
    <legend class="sr-only">{{ label }}</legend>
    <label v-for="option in options" :key="option.value" class="segmented__option">
      <input
        type="radio"
        class="sr-only"
        :name="name"
        :value="option.value"
        :checked="option.value === modelValue"
        @change="emit('update:modelValue', option.value)"
      />
      <span class="segmented__label">{{ option.label }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
.segmented {
  position: relative;
  display: flex;
  padding: 3px;
  border-radius: 22px;
  background: var(--sunken);
}

.segmented:disabled {
  opacity: 0.55;
}

.segmented__option {
  position: relative;
  flex: 1;
  min-width: 0;
  cursor: pointer;
}

/* The label is 38px high; the pseudo element covers the groove as well, which makes 44px to tap. */
.segmented__label::after {
  position: absolute;
  inset: -3px 0;
  content: '';
}

.segmented__label {
  display: grid;
  place-items: center;
  min-height: 38px;
  padding: 4px 8px;
  border-radius: 19px;
  color: var(--text-2);
  font-size: var(--fs-sub);
  font-weight: 550;
  text-align: center;
  transition:
    background-color var(--fast) ease,
    color var(--fast) ease;
}

input:checked + .segmented__label {
  background: var(--thumb);
  box-shadow: 0 1px 4px rgba(60, 36, 42, 0.14);
  color: var(--text);
  font-weight: 650;
}

input:focus-visible + .segmented__label {
  outline: 3px solid var(--accent);
  outline-offset: 1px;
}
</style>

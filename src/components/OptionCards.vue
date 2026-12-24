<script setup lang="ts" generic="Value extends string">
import { useId } from 'vue'

export interface OptionCard<Choice extends string> {
  value: Choice
  title: string
  text: string
  disabled?: boolean
}

/** Radio buttons with an explanation each, for choices that change what an amount means. */
const model = defineModel<Value | null>({ required: true })
defineProps<{ label: string; options: OptionCard<Value>[]; error?: string }>()
const name = useId()
</script>

<template>
  <fieldset class="options">
    <legend class="options__legend">{{ label }}</legend>
    <label v-for="option in options" :key="option.value" class="option" :class="{ 'is-disabled': option.disabled }">
      <input
        v-model="model"
        type="radio"
        class="option__input"
        :name="name"
        :value="option.value"
        :disabled="option.disabled"
        :aria-invalid="error ? true : undefined"
      />
      <span>
        <span class="option__title">{{ option.title }}</span>
        <span class="option__text">{{ option.text }}</span>
      </span>
    </label>
    <p v-if="error" class="field-error" role="alert">{{ error }}</p>
  </fieldset>
</template>

<style scoped>
.options {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.options__legend {
  margin: 0 4px 8px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.option {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 18px;
  background: var(--surface);
  box-shadow: inset 0 0 0 1px var(--separator);
  cursor: pointer;
}

.option:has(:checked) {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1.5px var(--accent);
}

.option:has(:focus-visible) {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.option.is-disabled {
  opacity: 0.55;
  cursor: default;
}

.option__input {
  flex: none;
  width: 22px;
  height: 22px;
  margin: 1px 0 0;
  border: 1.5px solid var(--track);
  border-radius: 50%;
  appearance: none;
}

.option__input:checked {
  border: 7px solid var(--accent);
}

.option__input:focus-visible {
  outline: none;
}

.option__title {
  display: block;
  font-weight: 600;
}

.option__text {
  display: block;
  margin-top: 1px;
  color: var(--text-2);
  font-size: var(--fs-foot);
  line-height: 1.45;
}

.option:has(:checked) .option__text {
  color: var(--text);
}
</style>

<script setup lang="ts">
import { nextTick, onMounted, useId, useTemplateRef, watch } from 'vue'
import FieldRow from './FieldRow.vue'

const model = defineModel<string>({ required: true })
const props = withDefaults(
  defineProps<{
    label: string
    placeholder?: string
    error?: string
    hint?: string
    type?: 'text' | 'url' | 'email'
    multiline?: boolean
    /** Label above the text, for long values and placeholders. */
    stacked?: boolean
    /** Earlier values offered by the keyboard, for example known brands. */
    suggestions?: string[]
  }>(),
  { type: 'text' },
)

const id = useId()
const listId = `${id}-list`

/** The note field grows with its text; `field-sizing` alone is not available on every iOS version. */
const area = useTemplateRef<HTMLTextAreaElement>('area')
function resize(): void {
  const element = area.value
  if (!element) return
  element.style.height = 'auto'
  element.style.height = `${element.scrollHeight}px`
}
onMounted(resize)
watch(model, () => props.multiline && nextTick(resize))
</script>

<template>
  <FieldRow :id="id" :label="label" :error="error" :hint="hint" :stacked="multiline || stacked" :compact="stacked">
    <textarea
      v-if="multiline"
      :id="id"
      ref="area"
      v-model="model"
      class="input input--area"
      rows="3"
      :placeholder="placeholder"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error || hint ? `${id}-note` : undefined"
    />
    <input
      v-else
      :id="id"
      v-model="model"
      class="input"
      :type="type"
      :placeholder="placeholder"
      :list="suggestions?.length ? listId : undefined"
      autocomplete="off"
      :autocapitalize="type === 'text' ? undefined : 'none'"
      :spellcheck="type === 'text' ? undefined : false"
      enterkeyhint="done"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error || hint ? `${id}-note` : undefined"
      @keydown.enter.prevent="($event.target as HTMLElement).blur()"
    />
    <datalist v-if="suggestions?.length" :id="listId">
      <option v-for="suggestion in suggestions" :key="suggestion" :value="suggestion" />
    </datalist>
  </FieldRow>
</template>

<style scoped>
.input {
  width: 100%;
  min-height: var(--touch);
  padding: 8px 0;
  border: 0;
  border-radius: 6px;
  background: none;
  appearance: none;
}

.input--area {
  display: block;
  min-height: 78px;
  padding: 0;
  line-height: 1.5;
  resize: none;
}

/* A text field is already marked by its caret; the row underline adds a visible focus state. */
.input:focus-visible {
  outline: none;
  box-shadow: 0 2px 0 -0.5px var(--accent);
}
</style>

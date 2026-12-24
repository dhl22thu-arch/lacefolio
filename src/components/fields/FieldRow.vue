<script setup lang="ts">
import AppIcon from '../AppIcon.vue'

/** Label, control and message of one form field. Controls refer to the message as `<id>-note`. */
defineProps<{
  id: string
  label: string
  error?: string
  hint?: string
  /** Label above the control instead of beside it. */
  stacked?: boolean
  /** For a stacked single line, which brings enough space around its text with it. */
  compact?: boolean
}>()
</script>

<template>
  <div class="field" :class="{ 'field--stacked': stacked, 'field--compact': compact }">
    <label class="field__label" :for="id">{{ label }}</label>
    <div class="field__control"><slot /></div>
    <p v-if="error" :id="`${id}-note`" class="field__note field-error">
      <AppIcon name="alert" :size="16" /><span>{{ error }}</span>
    </p>
    <p v-else-if="hint" :id="`${id}-note`" class="field__note">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field {
  display: grid;
  grid-template-columns: 5.75em minmax(0, 1fr);
  column-gap: 8px;
  align-items: center;
  padding: 3px 16px;
}

.field--stacked {
  grid-template-columns: minmax(0, 1fr);
  padding-top: 11px;
  padding-bottom: 11px;
}

.field__label {
  color: var(--text);
}

.field--stacked .field__label {
  margin-bottom: 6px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.field__control {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: var(--touch);
}

.field--stacked .field__control {
  min-height: 0;
}

.field__note {
  grid-column: 1 / -1;
  padding-bottom: 10px;
  color: var(--text-2);
  font-size: var(--fs-foot);
  line-height: 1.45;
}

.field--stacked .field__note {
  padding: 6px 0 0;
}

.field--compact {
  padding-bottom: 3px;
}

.field--compact .field__label {
  margin-bottom: 0;
}

.field--compact .field__note {
  padding: 3px 0 8px;
}

.field__note.field-error {
  color: var(--danger);
}
</style>

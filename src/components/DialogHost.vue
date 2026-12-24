<script setup lang="ts">
import { computed, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { useModalDialog } from '@/composables/modalDialog'
import type { DialogRequest } from '@/stores/ui'
import { useUiStore } from '@/stores/ui'
import ImpactTable from './ImpactTable.vue'

/** Renders the confirmation dialogs requested through `ui.ask()`. */
const ui = useUiStore()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
const { rendered, visible } = useModalDialog(
  dialog,
  () => ui.dialog !== null,
  () => ui.answer(null),
)

/** Keeps the text in place while the dialog fades out. */
const shown = shallowRef<DialogRequest | null>(null)
watch(
  () => ui.dialog,
  (request) => {
    if (request) shown.value = request
  },
  { immediate: true },
)

const titleId = useId()
const messageId = useId()
const sideBySide = computed(() => {
  const actions = shown.value?.actions ?? []
  return actions.length === 2 && actions.every((action) => action.label.length <= 6)
})
</script>

<template>
  <dialog
    ref="dialog"
    class="alert"
    :class="{ 'is-visible': visible }"
    role="alertdialog"
    :aria-labelledby="titleId"
    :aria-describedby="messageId"
    @cancel.prevent="ui.answer(null)"
  >
    <div class="alert__scrim" />
    <section v-if="rendered && shown" class="alert__panel">
      <div class="alert__text">
        <h2 :id="titleId" class="alert__title">{{ shown.title }}</h2>
        <div :id="messageId">
          <p v-if="shown.message" class="alert__message">{{ shown.message }}</p>
          <ImpactTable v-if="shown.impact" class="alert__impact" v-bind="shown.impact" />
        </div>
      </div>
      <div class="alert__actions" :class="{ 'alert__actions--row': sideBySide }">
        <button
          v-for="action in shown.actions"
          :key="action.value"
          type="button"
          class="button"
          :class="{ 'button--primary': action.role === 'primary', 'button--danger': action.role === 'destructive' }"
          @click="ui.answer(action.role === 'cancel' ? null : action.value)"
        >
          {{ action.label }}
        </button>
      </div>
    </section>
  </dialog>
</template>

<style scoped>
.alert {
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: 24px;
  overflow: hidden;
  border: 0;
  background: none;
  color: var(--text);
}

.alert[open] {
  display: grid;
  place-items: center;
}

.alert::backdrop {
  background: none;
}

.alert__scrim {
  position: absolute;
  inset: 0;
  background: var(--scrim);
  opacity: 0;
  transition: opacity 220ms ease;
}

.alert__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 340px;
  max-height: 100%;
  border-radius: 30px;
  background: var(--elevated);
  box-shadow: var(--shadow-float);
  opacity: 0;
  transform: scale(1.06);
  transition:
    opacity 220ms ease,
    transform 260ms var(--ease);
}

.is-visible .alert__scrim,
.is-visible .alert__panel {
  opacity: 1;
}

.is-visible .alert__panel {
  transform: none;
}

.alert__text {
  overflow-y: auto;
  padding: 24px 24px 4px;
}

.alert__title {
  font-size: var(--fs-headline);
  font-weight: 680;
}

.alert__message {
  margin-top: 6px;
  color: var(--text-2);
  font-size: var(--fs-sub);
  line-height: 1.55;
  white-space: pre-line;
}

.alert__impact {
  margin-top: 14px;
}

.alert__actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 18px 16px 16px;
}

.alert__actions--row {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>

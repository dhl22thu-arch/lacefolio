import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { DIALOG_CLOSE_DURATION } from '@/composables/modalDialog'
import type { ImpactRow } from '@/domain/item'
import type { Currency, PaymentTarget } from '@/domain/types'
import { copyText } from '@/shared/share'

export interface Toast {
  id: number
  message: string
  tone: 'plain' | 'success' | 'danger'
}

export interface DialogAction<Value extends string = string> {
  value: Value
  label: string
  role?: 'primary' | 'destructive' | 'cancel'
}

export interface DialogRequest<Value extends string = string> {
  title: string
  message?: string
  /** Amounts that the action would change, shown as "before → after". */
  impact?: { rows: ImpactRow[]; currency: Currency }
  actions: DialogAction<Value>[]
}

/** The bottom sheets. They are hosted once in the app shell, so every screen opens them the same way. */
export type SheetRequest =
  | { kind: 'PAYMENT'; itemId: string; target: PaymentTarget }
  | { kind: 'ENTRY'; itemId: string; entryId: string }
  | { kind: 'CORRECTION'; itemId: string; entryId: string }
  | { kind: 'REFUND'; itemId: string; entryId: string }
  | { kind: 'REALLOCATION'; itemId: string; from: PaymentTarget }
  | { kind: 'RECEIPT'; itemId: string }

interface PendingDialog {
  request: DialogRequest
  resolve: (value: string | null) => void
}

/** App-wide interface state: toasts, confirmation dialogs, unsaved edits and app updates. */
export const useUiStore = defineStore('ui', () => {
  const toasts = ref<Toast[]>([])
  let toastId = 0

  function toast(message: string, tone: Toast['tone'] = 'plain'): void {
    // Behind a modal dialog a message would be dimmed and not read out, so it waits until the
    // sheet that caused it has slid away.
    if (document.querySelector('dialog[open]')) setTimeout(() => showToast(message, tone), DIALOG_CLOSE_DURATION + 20)
    else showToast(message, tone)
  }

  function showToast(message: string, tone: Toast['tone']): void {
    toastId += 1
    const id = toastId
    toasts.value = [...toasts.value.slice(-1), { id, message, tone }]
    setTimeout(() => {
      toasts.value = toasts.value.filter((entry) => entry.id !== id)
    }, tone === 'danger' ? 6000 : 3200)
  }

  const queue = shallowRef<PendingDialog[]>([])
  const dialog = computed(() => queue.value[0]?.request ?? null)

  /** Shows a confirmation dialog and resolves with the chosen value, or `null` when dismissed. */
  function ask<Value extends string>(request: DialogRequest<Value>): Promise<Value | null> {
    return new Promise((resolve) => {
      const pending: PendingDialog = { request, resolve: (value) => resolve(value as Value | null) }
      queue.value = [...queue.value, pending]
    })
  }

  function answer(value: string | null): void {
    const [current, ...rest] = queue.value
    queue.value = rest
    current?.resolve(value)
  }

  /** Copies text and says so. If the browser refuses, the text is shown for copying by hand. */
  async function copy(text: string, message: string): Promise<void> {
    if (await copyText(text)) {
      toast(message, 'success')
      return
    }
    await ask({
      title: '没能自动复制，请长按下面的文字',
      message: text,
      actions: [{ value: 'close', label: '好', role: 'cancel' }],
    })
  }

  const sheet = shallowRef<SheetRequest | null>(null)

  function openSheet(request: SheetRequest): void {
    sheet.value = request
  }

  function closeSheet(): void {
    sheet.value = null
  }

  /** Forms that currently hold input the user has not saved. */
  const unsavedForms = ref<string[]>([])
  const hasUnsavedEdits = computed(() => unsavedForms.value.length > 0)

  function setUnsaved(key: string, unsaved: boolean): void {
    const others = unsavedForms.value.filter((entry) => entry !== key)
    unsavedForms.value = unsaved ? [...others, key] : others
  }

  /** Activates a downloaded app update; `null` while the app is up to date. */
  const applyUpdate = shallowRef<(() => void) | null>(null)
  /** Another tab activated an update while this one had unsaved edits. */
  const reloadPending = ref(false)

  return {
    toasts,
    toast,
    dialog,
    ask,
    answer,
    copy,
    sheet,
    openSheet,
    closeSheet,
    hasUnsavedEdits,
    setUnsaved,
    applyUpdate,
    reloadPending,
  }
})

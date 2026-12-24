<script setup lang="ts">
import { computed, provide, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import BaseSheet from '@/components/BaseSheet.vue'
import type { ItemView } from '@/domain/selectors'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore, type SheetRequest } from '@/stores/ui'
import EntryDetails from './EntryDetails.vue'
import PaymentForm from './PaymentForm.vue'
import ReallocationForm from './ReallocationForm.vue'
import ReceiptForm from './ReceiptForm.vue'
import RefundForm from './RefundForm.vue'
import { SHEET_HELD } from './useItemOperation'

/** Hosts every bottom sheet that works on one record. */
const ui = useUiStore()
const ledger = useLedgerStore()
const route = useRoute()

/** Stays set while the sheet slides out, so its content does not vanish first. */
const shown = shallowRef<SheetRequest | null>(null)
/** A new key per request gives every opening fresh input and its own operation id. */
const opening = ref(0)
const dirty = ref(false)
const held = ref(false)
provide(SHEET_HELD, held)

watch(
  () => ui.sheet,
  (request) => {
    dirty.value = false
    if (!request) return
    held.value = false
    shown.value = request
    opening.value += 1
  },
)
watch(dirty, (value) => ui.setUnsaved('sheet', value))
watch(() => route.fullPath, ui.closeSheet)

const liveView = computed(() => (shown.value ? ledger.findView(shown.value.itemId) : undefined))
const view = shallowRef<ItemView | undefined>()
watch([liveView, held], () => held.value || (view.value = liveView.value), { flush: 'sync' })
const entry = computed(() => {
  const request = shown.value
  return request && 'entryId' in request
    ? view.value?.item.ledger.find((candidate) => candidate.id === request.entryId)
    : undefined
})
const title = computed(() => {
  switch (shown.value?.kind) {
    case 'PAYMENT':
      return '记录付款'
    case 'CORRECTION':
      return '更正记录'
    case 'REFUND':
      return '记录退款'
    case 'REALLOCATION':
      return '转移多付金额'
    case 'RECEIPT':
      return view.value?.item.lifecycle === 'WISHLIST' ? '放入衣橱' : '确认收货'
    default:
      return '流水详情'
  }
})

async function close(): Promise<void> {
  if (dirty.value) {
    const choice = await ui.ask({
      title: '放弃这次填写？',
      actions: [
        { value: 'stay', label: '继续填写', role: 'cancel' },
        { value: 'discard', label: '放弃', role: 'destructive' },
      ],
    })
    if (choice !== 'discard') return
  }
  ui.closeSheet()
}
</script>

<template>
  <BaseSheet :open="ui.sheet !== null" :title="title" @close="close">
    <div v-if="shown" :key="opening">
      <template v-if="view">
        <PaymentForm
          v-if="shown.kind === 'PAYMENT'"
          :view="view"
          :target="shown.target"
          @dirty="dirty = $event"
          @done="ui.closeSheet()"
        />
        <PaymentForm
          v-else-if="shown.kind === 'CORRECTION' && entry"
          :view="view"
          :target="entry.target"
          :entry="entry"
          @dirty="dirty = $event"
          @done="ui.closeSheet()"
        />
        <RefundForm
          v-else-if="shown.kind === 'REFUND' && entry"
          :view="view"
          :entry="entry"
          @dirty="dirty = $event"
          @done="ui.closeSheet()"
        />
        <ReallocationForm
          v-else-if="shown.kind === 'REALLOCATION'"
          :view="view"
          :from="shown.from"
          @done="ui.closeSheet()"
        />
        <ReceiptForm v-else-if="shown.kind === 'RECEIPT'" :view="view" @done="ui.closeSheet()" />
        <EntryDetails v-else-if="entry" :view="view" :entry="entry" @done="ui.closeSheet()" />
        <p v-else class="muted">这笔流水已经不存在。</p>
      </template>
      <p v-else class="muted">这条记录已在别处删除。</p>
    </div>
  </BaseSheet>
</template>

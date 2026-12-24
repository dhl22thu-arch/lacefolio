<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import StatusPill from '@/components/StatusPill.vue'
import { formatDate, formatTimestamp } from '@/domain/dates'
import { financeImpact } from '@/domain/item'
import { targetName } from '@/domain/labels'
import { entriesVoidedWith, isValidEntry, refundableAmount, refundsOf, voidEntry } from '@/domain/ledger'
import { formatMoney } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import type { LedgerEntry } from '@/domain/types'
import { useUiStore } from '@/stores/ui'
import SheetItem from './SheetItem.vue'
import { useItemOperation } from './useItemOperation'

/** One history entry with everything that can be done about it. History is never edited in place. */
const props = defineProps<{ view: ItemView; entry: LedgerEntry }>()
const emit = defineEmits<{ done: [] }>()

const ui = useUiStore()
const { saving, failure, run } = useItemOperation(() => props.view)

const item = computed(() => props.view.item)
const name = computed(() => targetName(item.value, props.entry.target))
const valid = computed(() => isValidEntry(props.entry))
const isPayment = computed(() => props.entry.type === 'PAYMENT')
const refundable = computed(() => refundableAmount(item.value, props.entry.id))
const refunds = computed(() => refundsOf(item.value, props.entry.id))
const origin = computed(() => item.value.ledger.find((entry) => entry.id === props.entry.originalPaymentId) ?? null)
const replaced = computed(() => item.value.ledger.find((entry) => entry.id === props.entry.replacesId) ?? null)
const replacement = computed(() => item.value.ledger.find((entry) => entry.replacesId === props.entry.id) ?? null)
/** Payments with refunds can only be voided together with them, or after them. */
const blockedByRefunds = computed(() => {
  const together = new Set(entriesVoidedWith(item.value, props.entry.id).map((entry) => entry.id))
  return refunds.value.some((refund) => !together.has(refund.id))
})

async function voidThis(): Promise<void> {
  const now = new Date().toISOString()
  const choice = await ui.ask({
    title: props.entry.reallocation ? '作废这次转移？' : `作废这笔${isPayment.value ? '付款' : '退款'}？`,
    message: props.entry.reallocation
      ? '转移的两边会一起作废，记录仍保留在流水中。'
      : '作废后不再计入金额，但会保留在流水中，不能恢复。',
    impact: {
      rows: financeImpact(item.value, voidEntry(item.value, props.entry.id, now)),
      currency: item.value.currency,
    },
    actions: [
      { value: 'back', label: '保留', role: 'cancel' },
      { value: 'void', label: '作废', role: 'destructive' },
    ],
  })
  if (choice !== 'void') return
  if (!(await run((current, context) => voidEntry(current, props.entry.id, context.now)))) return
  ui.toast('已作废', 'success')
  emit('done')
}
</script>

<template>
  <div>
    <SheetItem :view="view" />
    <div class="card card--padded summary">
      <p class="summary__title">
        {{ name }}{{ isPayment ? '付款' : '退款' }}
        <StatusPill v-if="!valid" tone="neutral" icon="ban">已作废</StatusPill>
        <StatusPill v-else-if="entry.reallocation" tone="accent" icon="swap">多付转移</StatusPill>
      </p>
      <p class="summary__amount" :class="{ 'is-void': !valid }">
        <MoneyText :amount="isPayment ? entry.amount : -entry.amount" :currency="item.currency" size="hero" />
      </p>
      <dl class="facts">
        <div>
          <dt>{{ isPayment ? '付款日期' : '到账日期' }}</dt>
          <dd>{{ formatDate(entry.date) }}</dd>
        </div>
        <div v-if="origin">
          <dt>对应付款</dt>
          <dd>{{ formatDate(origin.date) }} {{ formatMoney(origin.amount, item.currency) }}</dd>
        </div>
        <div v-if="refunds.length > 0">
          <dt>剩余可退</dt>
          <dd><MoneyText :amount="refundable" :currency="item.currency" /></dd>
        </div>
        <div v-if="replaced">
          <dt>更正自</dt>
          <dd>{{ formatDate(replaced.date) }} {{ formatMoney(replaced.amount, item.currency) }}</dd>
        </div>
        <div v-if="replacement">
          <dt>更正为</dt>
          <dd>{{ formatDate(replacement.date) }} {{ formatMoney(replacement.amount, item.currency) }}</dd>
        </div>
        <div v-if="entry.note">
          <dt>备注</dt>
          <dd>{{ entry.note }}</dd>
        </div>
        <div>
          <dt>记录时间</dt>
          <dd>{{ formatTimestamp(entry.createdAt) }}</dd>
        </div>
        <div v-if="entry.voidedAt">
          <dt>作废时间</dt>
          <dd>{{ formatTimestamp(entry.voidedAt) }}</dd>
        </div>
      </dl>
    </div>

    <p v-if="failure" class="notice notice--danger message" role="alert">
      <AppIcon name="alert" :size="20" /><span>{{ failure }}</span>
    </p>
    <template v-if="valid">
      <div class="list actions">
        <button
          v-if="isPayment && !entry.reallocation && refundable > 0"
          type="button"
          class="row"
          @click="ui.openSheet({ kind: 'REFUND', itemId: item.id, entryId: entry.id })"
        >
          <AppIcon name="undo" :size="22" class="row__icon" /><span class="row__main">记录退款</span>
        </button>
        <button
          v-if="!entry.reallocation && !blockedByRefunds"
          type="button"
          class="row"
          @click="ui.openSheet({ kind: 'CORRECTION', itemId: item.id, entryId: entry.id })"
        >
          <AppIcon name="pencil" :size="22" class="row__icon" /><span class="row__main">更正金额、日期或项目</span>
        </button>
        <button v-if="!blockedByRefunds" type="button" class="row row--danger" :disabled="saving" @click="voidThis">
          <AppIcon name="ban" :size="22" class="row__icon" /><span class="row__main row__title">作废这笔记录</span>
        </button>
      </div>
      <p v-if="blockedByRefunds" class="group-note">这笔付款有关联退款。要更正或作废它，请先作废对应的退款。</p>
    </template>
  </div>
</template>

<style scoped>
.summary__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--text-2);
  font-size: var(--fs-sub);
}

.summary__amount {
  margin: 2px 0 12px;
}

.summary__amount.is-void {
  color: var(--text-2);
  text-decoration: line-through;
}

.facts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding-top: 12px;
  border-top: 1px dashed var(--stitch);
  font-size: var(--fs-sub);
}

.facts > div {
  display: grid;
  grid-template-columns: 5.5em minmax(0, 1fr);
  gap: 8px;
}

.facts dt {
  color: var(--text-2);
}

.facts dd {
  font-variant-numeric: tabular-nums;
}

.message,
.actions {
  margin-top: 14px;
}
</style>

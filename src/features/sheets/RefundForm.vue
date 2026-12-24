<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import DateField from '@/components/fields/DateField.vue'
import MoneyField from '@/components/fields/MoneyField.vue'
import TextField from '@/components/fields/TextField.vue'
import ImpactTable from '@/components/ImpactTable.vue'
import OptionCards, { type OptionCard } from '@/components/OptionCards.vue'
import { formatDate, isValidLocalDate } from '@/domain/dates'
import { DOMAIN_MESSAGES } from '@/domain/errors'
import { financeImpact, LIMITS } from '@/domain/item'
import { targetName } from '@/domain/labels'
import { canReduceBy, recordRefund, refundableAmount, type OperationContext, type RefundOutcome } from '@/domain/ledger'
import { formatMoney, moneyErrorMessage, parseMoney, toDecimalText } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import type { Item, LedgerEntry } from '@/domain/types'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import SheetItem from './SheetItem.vue'
import { useItemOperation } from './useItemOperation'

/** Records a refund of one payment and asks what it means for the order. */
const props = defineProps<{ view: ItemView; entry: LedgerEntry }>()
const emit = defineEmits<{ done: []; dirty: [value: boolean] }>()

const ledger = useLedgerStore()
const ui = useUiStore()
const { saving, failure, run, preview } = useItemOperation(() => props.view)

const item = computed(() => props.view.item)
const currency = computed(() => item.value.currency)
const refundable = computed(() => refundableAmount(item.value, props.entry.id))
const name = computed(() => targetName(item.value, props.entry.target))

const initialAmount = toDecimalText(refundable.value, currency.value, true)
const amountText = ref(initialAmount)
const date = ref(ledger.today)
const note = ref('')
const outcome = ref<RefundOutcome | null>(null)
watch([amountText, date, note, outcome], () => emit('dirty', true))

const amount = computed(() => {
  const result = parseMoney(amountText.value, currency.value)
  return result.ok ? result.value : 0
})
const reducible = computed(() => canReduceBy(item.value, props.entry.target, amount.value))
/** On a cancelled order a refund is plain bookkeeping, so there is nothing to decide. */
const needsOutcome = computed(() => props.view.finance.collectible)

const options = computed<OptionCard<RefundOutcome>[]>(() => [
  { value: 'REOPEN', title: '之后还要补付', text: `应付金额不变，退回的部分重新算作待付${name.value}。` },
  {
    value: 'REDUCE',
    title: '卖家同步降价',
    text: reducible.value ? '应付金额一起减少，不会重新产生待付。' : '应付金额未知或不够减，请先在编辑里调整价格。',
    disabled: !reducible.value,
  },
  { value: 'CANCEL', title: '取消这笔订单', text: '停止待付和提醒。没有退回的部分仍计入已付净额。' },
])
watch(reducible, (possible) => {
  if (!possible && outcome.value === 'REDUCE') outcome.value = null
})

const submitted = ref(false)
const errors = computed(() => {
  const result: { amount?: string; date?: string; note?: string; outcome?: string } = {}
  const parsed = parseMoney(amountText.value, currency.value)
  if (!parsed.ok) result.amount = moneyErrorMessage(parsed.error, currency.value)
  else if (parsed.value === 0) result.amount = DOMAIN_MESSAGES.AMOUNT_NOT_POSITIVE
  else if (parsed.value > refundable.value) {
    result.amount = `这笔付款最多可退 ${formatMoney(refundable.value, currency.value)}`
  }
  if (!isValidLocalDate(date.value)) result.date = '请选择日期'
  else if (date.value > ledger.today) result.date = DOMAIN_MESSAGES.FUTURE_DATE
  else if (date.value < props.entry.date) result.date = DOMAIN_MESSAGES.REFUND_BEFORE_PAYMENT
  if (note.value.trim().length > LIMITS.entryNote) result.note = `最多 ${LIMITS.entryNote} 个字`
  if (needsOutcome.value && outcome.value === null && submitted.value) result.outcome = '请选择退款之后怎么处理'
  return result
})

function change(current: Item, context: OperationContext): Item {
  return recordRefund(
    current,
    {
      originalPaymentId: props.entry.id,
      amount: amount.value,
      date: date.value,
      note: note.value,
      outcome: outcome.value ?? 'REOPEN',
    },
    context,
  )
}
const after = preview(change)
const impact = computed(() => {
  if (!after.value || (needsOutcome.value && outcome.value === null)) return []
  return financeImpact(item.value, after.value)
})

async function save(): Promise<void> {
  submitted.value = true
  if (saving.value || Object.values(errors.value).some(Boolean)) return
  if (!(await run(change))) return
  ui.toast(outcome.value === 'CANCEL' ? '已记录退款并取消订单' : '已记录退款', 'success')
  emit('done')
}
</script>

<template>
  <form novalidate @submit.prevent="save">
    <SheetItem :view="view" />
    <p class="origin">
      对应 {{ formatDate(entry.date) }}的{{ name }}付款 {{ formatMoney(entry.amount, currency) }}，可退
      {{ formatMoney(refundable, currency) }}。
    </p>
    <div class="list">
      <MoneyField v-model="amountText" label="退款金额" :currency="currency" :error="errors.amount" hero />
      <DateField v-model="date" label="到账日期" :max="ledger.today" :error="errors.date" />
      <TextField v-model="note" label="备注" placeholder="可选" :error="errors.note" />
    </div>
    <OptionCards
      v-if="needsOutcome"
      v-model="outcome"
      class="outcome"
      label="退款之后怎么处理？"
      :options="options"
      :error="errors.outcome"
    />
    <ImpactTable v-if="impact.length > 0" class="impact-preview" :rows="impact" :currency="currency" />
    <p v-if="failure" class="notice notice--danger" role="alert">
      <AppIcon name="alert" :size="20" /><span>{{ failure }}</span>
    </p>
    <button type="submit" class="button button--primary button--block submit" :disabled="saving">
      {{ saving ? '正在保存…' : '保存退款记录' }}
    </button>
  </form>
</template>

<style scoped>
.origin {
  margin: 0 4px 12px;
  color: var(--text-2);
  font-size: var(--fs-sub);
  font-variant-numeric: tabular-nums;
}

.outcome,
.impact-preview {
  margin-top: 16px;
}

.submit {
  margin-top: 16px;
}
</style>

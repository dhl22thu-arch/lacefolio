<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChipGroup from '@/components/ChipGroup.vue'
import DateField from '@/components/fields/DateField.vue'
import MoneyField from '@/components/fields/MoneyField.vue'
import TextField from '@/components/fields/TextField.vue'
import ImpactTable from '@/components/ImpactTable.vue'
import { isValidLocalDate } from '@/domain/dates'
import { DOMAIN_MESSAGES } from '@/domain/errors'
import { computeFinance, findLine, payableLines, type PayableLine } from '@/domain/finance'
import { financeImpact, LIMITS } from '@/domain/item'
import { targetName, UNKNOWN_AMOUNT } from '@/domain/labels'
import { recordPayment, replaceEntry, type OperationContext } from '@/domain/ledger'
import { formatMoney, moneyErrorMessage, parseMoney, toDecimalText } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import { targetKey, type Item, type LedgerEntry, type Minor, type PaymentTarget } from '@/domain/types'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import SheetItem from './SheetItem.vue'
import { useItemOperation } from './useItemOperation'

/** Records a payment, or corrects an existing entry by replacing it. */
const props = defineProps<{ view: ItemView; target: PaymentTarget; entry?: LedgerEntry }>()
const emit = defineEmits<{ done: []; dirty: [value: boolean] }>()

const ledger = useLedgerStore()
const ui = useUiStore()
const { saving, failure, run, preview } = useItemOperation(() => props.view)

const currency = computed(() => props.view.item.currency)
const isRefund = props.entry?.type === 'REFUND'

const selectedKey = ref<string | null>(targetKey(props.target))
const lines = computed(() => payableLines(props.view.finance))
const line = computed(() => lines.value.find((entry) => targetKey(entry.target) === selectedKey.value) ?? null)

/** Payables worth offering: anything open for a new payment, anything ever due for a correction. */
const targetOptions = computed(() =>
  isRefund
    ? []
    : lines.value
        .filter((entry) => targetKey(entry.target) === selectedKey.value || (props.entry ? entry.due !== 0 : entry.open !== 0))
        .map((entry) => ({ value: targetKey(entry.target), label: optionLabel(entry) })),
)

function optionLabel(entry: PayableLine): string {
  const name = targetName(props.view.item, entry.target)
  if (props.entry) return name
  return `${name} ${entry.open === null ? UNKNOWN_AMOUNT : formatMoney(entry.open, currency.value)}`
}

function openAmountText(entry: PayableLine | null): string {
  return entry?.open ? toDecimalText(entry.open, currency.value, true) : ''
}

const initial = {
  key: selectedKey.value,
  amount: props.entry ? toDecimalText(props.entry.amount, currency.value, true) : openAmountText(line.value),
  date: props.entry?.date ?? ledger.today,
  note: props.entry?.note ?? '',
}
const amountText = ref(initial.amount)
const date = ref(initial.date)
const note = ref(initial.note)

/** The suggestion follows the chosen payable until the user types an amount of their own. */
let suggested = initial.amount
watch(line, (next) => {
  if (props.entry || amountText.value !== suggested) return
  suggested = openAmountText(next)
  amountText.value = suggested
})

const dirty = computed(() => amountText.value !== suggested || date.value !== initial.date || note.value !== initial.note)
watch(dirty, (value) => emit('dirty', value))

// ------------------------------------------------------------------ validation

const submitted = ref(false)
const amount = computed(() => parseMoney(amountText.value, currency.value))
const errors = computed(() => {
  const result: { amount?: string; date?: string; note?: string } = {}
  if (!amount.value.ok) result.amount = moneyErrorMessage(amount.value.error, currency.value)
  else if (amount.value.value === 0) result.amount = DOMAIN_MESSAGES.AMOUNT_NOT_POSITIVE
  if (!isValidLocalDate(date.value)) result.date = '请选择日期'
  else if (date.value > ledger.today) result.date = DOMAIN_MESSAGES.FUTURE_DATE
  if (note.value.trim().length > LIMITS.entryNote) result.note = `最多 ${LIMITS.entryNote} 个字`
  return result
})
/** An empty amount is only an error after trying to save; a malformed one is shown at once. */
const shownErrors = computed<{ amount?: string; date?: string; note?: string }>(() => {
  const { amount: amountError, ...others } = errors.value
  const typing = amountText.value.trim() === '' && !submitted.value
  return typing ? others : { amount: amountError, ...others }
})

function change(item: Item, context: OperationContext): Item {
  const target = line.value?.target ?? props.target
  const input = { target, amount: amount.value.ok ? amount.value.value : 0, date: date.value, note: note.value }
  return props.entry ? replaceEntry(item, props.entry.id, input, context) : recordPayment(item, input, context)
}

// --------------------------------------------------------------------- preview

const after = preview(change)
const afterLine = computed(() =>
  after.value && line.value ? (findLine(computeFinance(after.value), line.value.target) ?? null) : null,
)
/** Additional overpayment caused by this entry. */
const extraExcess = computed<Minor>(() =>
  Math.max((afterLine.value?.excess ?? 0) - (line.value?.excess ?? 0), 0),
)
const impact = computed(() => (props.entry && after.value ? financeImpact(props.view.item, after.value) : []))

const outcomeText = computed(() => {
  if (!afterLine.value || props.entry || !after.value) return null
  const name = targetName(props.view.item, afterLine.value.target)
  const { open } = afterLine.value
  if (open === null) return `${name}的应付金额还没有确认，这笔付款会先记下来。`
  if (open > 0) return `保存后，${name}还差 ${formatMoney(open, currency.value)}。`
  const { outstanding } = computeFinance(after.value)
  if (outstanding === null) return `保存后，${name}付清，还有其他金额待确认。`
  if (outstanding > 0) return `保存后，${name}付清，其他款项还差 ${formatMoney(outstanding, currency.value)}。`
  return `保存后，${name}付清，这条记录没有其他待付款项。`
})

async function save(): Promise<void> {
  submitted.value = true
  if (saving.value || Object.values(errors.value).some(Boolean)) return
  if (extraExcess.value > 0) {
    const choice = await ui.ask({
      title: `确认多付 ${formatMoney(extraExcess.value, currency.value)}？`,
      message: '多付部分会单独显示，不会自动抵扣其他款项，也不会改变约定的尾款。',
      actions: [
        { value: 'back', label: '返回修改', role: 'cancel' },
        { value: 'save', label: '确认保存', role: 'primary' },
      ],
    })
    if (choice !== 'save') return
  }
  const name = targetName(props.view.item, line.value?.target ?? props.target)
  if (!(await run(change))) return
  ui.toast(props.entry ? '已更正，原记录保留在流水中' : `已记录${name}`, 'success')
  emit('done')
}
</script>

<template>
  <form novalidate @submit.prevent="save">
    <SheetItem :view="view" />
    <ChipGroup
      v-if="targetOptions.length > 1"
      v-model="selectedKey"
      class="targets"
      label="付款项目"
      :options="targetOptions"
    />
    <div class="list">
      <MoneyField
        v-model="amountText"
        :label="isRefund ? '退款金额' : `实付${targetName(view.item, line?.target ?? target)}`"
        :currency="currency"
        :error="shownErrors.amount"
        hero
      />
      <DateField
        v-model="date"
        :label="isRefund ? '退款日期' : '付款日期'"
        :max="ledger.today"
        :error="shownErrors.date"
      />
      <TextField v-model="note" label="备注" placeholder="可选" :error="shownErrors.note" />
    </div>

    <div class="result" aria-live="polite">
      <p v-if="extraExcess > 0" class="notice notice--warning">
        <AppIcon name="alert" :size="20" />
        <span>比待付金额多 {{ formatMoney(extraExcess, currency) }}，多付部分会单独显示。</span>
      </p>
      <p v-else-if="outcomeText" class="result__text">{{ outcomeText }}</p>
      <template v-if="entry">
        <ImpactTable v-if="impact.length > 0" :rows="impact" :currency="currency" />
        <p class="result__text">原记录会作废并保留在流水中。</p>
      </template>
    </div>

    <p v-if="failure" class="notice notice--danger" role="alert">
      <AppIcon name="alert" :size="20" /><span>{{ failure }}</span>
    </p>
    <button type="submit" class="button button--primary button--block submit" :disabled="saving">
      {{ saving ? '正在保存…' : entry ? '保存更正' : '保存付款记录' }}
    </button>
    <p v-if="!entry" class="footnote">这里只记录已经在别处完成的付款，不会发起交易。</p>
  </form>
</template>

<style scoped>
.targets {
  margin-bottom: 14px;
}

.result {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin: 12px 0;
}

.result__text {
  margin: 0 4px;
  color: var(--text-2);
  font-size: var(--fs-sub);
  font-variant-numeric: tabular-nums;
}

.submit {
  margin-top: 12px;
}

.footnote {
  margin-top: 10px;
  color: var(--text-2);
  font-size: var(--fs-caption);
  text-align: center;
}
</style>

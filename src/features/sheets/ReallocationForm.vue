<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ChipGroup from '@/components/ChipGroup.vue'
import MoneyField from '@/components/fields/MoneyField.vue'
import ImpactTable from '@/components/ImpactTable.vue'
import { DOMAIN_MESSAGES } from '@/domain/errors'
import { findLine, payableLines } from '@/domain/finance'
import { financeImpact } from '@/domain/item'
import { targetName } from '@/domain/labels'
import { reallocatableAmount, reallocateExcess, type OperationContext } from '@/domain/ledger'
import { formatMoney, moneyErrorMessage, parseMoney, toDecimalText } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import { targetKey, type Item, type PaymentTarget } from '@/domain/types'
import { useUiStore } from '@/stores/ui'
import SheetItem from './SheetItem.vue'
import { useItemOperation } from './useItemOperation'

/** Moves an overpayment to another open payable. Only ever done on explicit request. */
const props = defineProps<{ view: ItemView; from: PaymentTarget }>()
const emit = defineEmits<{ done: []; dirty: [value: boolean] }>()

const ui = useUiStore()
const { saving, failure, run, preview } = useItemOperation(() => props.view)

const item = computed(() => props.view.item)
const currency = computed(() => item.value.currency)
const excess = computed(() => findLine(props.view.finance, props.from)?.excess ?? 0)
const targets = computed(() =>
  payableLines(props.view.finance).filter((line) => reallocatableAmount(item.value, props.from, line.target) > 0),
)
const options = computed(() =>
  targets.value.map((line) => ({
    value: targetKey(line.target),
    label: `${targetName(item.value, line.target)} 待付 ${formatMoney(line.open ?? 0, currency.value)}`,
  })),
)
const selectedKey = ref<string | null>(options.value[0]?.value ?? null)
const to = computed(() => targets.value.find((line) => targetKey(line.target) === selectedKey.value)?.target ?? null)
const limit = computed(() => (to.value ? reallocatableAmount(item.value, props.from, to.value) : 0))

const amountText = ref(toDecimalText(limit.value, currency.value, true))
watch(limit, (next) => (amountText.value = toDecimalText(next, currency.value, true)))

const error = computed(() => {
  const parsed = parseMoney(amountText.value, currency.value)
  if (!parsed.ok) return moneyErrorMessage(parsed.error, currency.value)
  if (parsed.value === 0) return DOMAIN_MESSAGES.AMOUNT_NOT_POSITIVE
  return parsed.value > limit.value ? `最多可以转移 ${formatMoney(limit.value, currency.value)}` : undefined
})

function change(current: Item, context: OperationContext): Item {
  const parsed = parseMoney(amountText.value, currency.value)
  if (!to.value) return current
  return reallocateExcess(
    current,
    { from: props.from, to: to.value, amount: parsed.ok ? parsed.value : 0, note: '' },
    context,
  )
}
const after = preview(change)
const impact = computed(() => (after.value ? financeImpact(item.value, after.value) : []))

async function save(): Promise<void> {
  if (saving.value || error.value || !to.value) return
  if (!(await run(change))) return
  ui.toast('已转移多付金额', 'success')
  emit('done')
}
</script>

<template>
  <form novalidate @submit.prevent="save">
    <SheetItem :view="view" />
    <p class="explanation">
      {{ targetName(item, from) }}多付了 {{ formatMoney(excess, currency) }}。转移后总支出不变，只是把多出的部分算到另一笔待付款项上。
    </p>
    <ChipGroup v-model="selectedKey" class="targets" label="转移到" :options="options" />
    <div class="list">
      <MoneyField v-model="amountText" label="转移金额" :currency="currency" :error="error" hero />
    </div>
    <ImpactTable v-if="impact.length > 0" class="impact-preview" :rows="impact" :currency="currency" />
    <p v-if="failure" class="notice notice--danger" role="alert">
      <AppIcon name="alert" :size="20" /><span>{{ failure }}</span>
    </p>
    <button type="submit" class="button button--primary button--block submit" :disabled="saving || !to">
      {{ saving ? '正在保存…' : '确认转移' }}
    </button>
  </form>
</template>

<style scoped>
.explanation {
  margin: 0 4px 12px;
  color: var(--text-2);
  font-size: var(--fs-sub);
}

.targets {
  margin-bottom: 14px;
}

.impact-preview,
.submit {
  margin-top: 16px;
}
</style>

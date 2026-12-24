<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import MoneyField from '@/components/fields/MoneyField.vue'
import SelectField from '@/components/fields/SelectField.vue'
import SwitchField from '@/components/fields/SwitchField.vue'
import TextField from '@/components/fields/TextField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import type { FeeForm, FormErrors } from '@/domain/form'
import { feeEntries, LIMITS } from '@/domain/item'
import { FEE_KIND_LABELS, FEE_MODE_LABELS } from '@/domain/labels'
import { FEE_KINDS, FEE_MODES, type Currency, type FeeMode, type Item } from '@/domain/types'
import { createId } from '@/shared/id'

const fees = defineModel<FeeForm[]>({ required: true })
const props = defineProps<{ currency: Currency; errors: FormErrors; item: Item }>()

const kindOptions = FEE_KINDS.map((value) => ({ value, label: FEE_KIND_LABELS[value] }))
const modeOptions = FEE_MODES.map((value) => ({ value, label: FEE_MODE_LABELS[value] }))
const MODE_TEXT: Record<FeeMode, string> = {
  INCLUDED: '已经算在商品总价里，只作说明，不会重复计算。',
  BUNDLED: '和尾款一起付，会加进应付尾款。',
  SEPARATE: '不和尾款一起付，单独记录付款。',
}

function add(): void {
  fees.value = [
    ...fees.value,
    { id: createId(), kind: 'SHIPPING', label: '', mode: 'BUNDLED', amountText: '', amountUnknown: false },
  ]
}

function remove(id: string): void {
  fees.value = fees.value.filter((fee) => fee.id !== id)
}

/** Recorded money must keep the fee it was paid for. */
const hasEntries = (fee: FeeForm) => feeEntries(props.item, fee.id).length > 0
const hasLiveEntries = (fee: FeeForm) => feeEntries(props.item, fee.id).some((entry) => entry.voidedAt === null)
</script>

<template>
  <div class="fees">
    <div v-for="(fee, index) in fees" :key="fee.id" class="list" role="group" :aria-label="`第 ${index + 1} 项费用`">
      <SelectField v-model="fee.kind" label="费用类型" :options="kindOptions" />
      <TextField v-if="fee.kind === 'OTHER' || fee.label" v-model="fee.label" label="名称" placeholder="可选，例如 改衣费" />
      <div class="fees__mode">
        <SegmentedControl v-model="fee.mode" label="支付方式" :options="modeOptions" :disabled="hasLiveEntries(fee)" />
        <p>{{ hasLiveEntries(fee) ? '这项费用已有付款，支付方式不能再改。' : MODE_TEXT[fee.mode] }}</p>
      </div>
      <MoneyField
        v-if="!fee.amountUnknown"
        v-model="fee.amountText"
        label="金额"
        :currency="currency"
        :error="errors[`fee-${fee.id}`]"
      />
      <SwitchField v-model="fee.amountUnknown" label="金额待确认" />
      <button v-if="!hasEntries(fee)" type="button" class="row row--danger" @click="remove(fee.id)">
        <AppIcon name="trash" :size="20" class="row__icon" /><span class="row__title">移除这项费用</span>
      </button>
    </div>
    <button v-if="fees.length < LIMITS.fees" type="button" class="button button--soft button--block" @click="add">
      <AppIcon name="plus" :size="20" />添加费用
    </button>
  </div>
</template>

<style scoped>
.fees {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

.fees__mode {
  padding: 12px 16px;
}

.fees__mode p {
  margin-top: 8px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}
</style>

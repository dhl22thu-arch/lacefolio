<script setup lang="ts">
import { computed } from 'vue'
import BaseSheet from '@/components/BaseSheet.vue'
import ChipGroup from '@/components/ChipGroup.vue'
import { CURRENCY_LABELS } from '@/domain/labels'
import {
  distinctBrands,
  EMPTY_PLAN_FILTER,
  PLAN_SORT_LABELS,
  PLAN_SORTS,
  STATUS_FILTER_LABELS,
  STATUS_FILTERS,
  type PlanFilter,
  type PlanSort,
} from '@/domain/selectors'
import { CURRENCIES } from '@/domain/types'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'

const filter = defineModel<PlanFilter>({ required: true })
defineProps<{ open: boolean; resultCount: number }>()
const emit = defineEmits<{ close: [] }>()

const ledger = useLedgerStore()
const settings = useSettingsStore()

const sort = computed({
  get: () => settings.preferences.planSort as PlanSort | null,
  set: (value) => {
    if (value) void settings.setPreference('planSort', value)
  },
})

function field<Key extends 'status' | 'currency' | 'brand'>(key: Key) {
  return computed({
    get: () => filter.value[key],
    set: (value: PlanFilter[Key]) => {
      filter.value = { ...filter.value, [key]: value }
    },
  })
}
const status = field('status')
const currency = field('currency')
const brand = field('brand')

const sortOptions = PLAN_SORTS.map((value) => ({ value, label: PLAN_SORT_LABELS[value] }))
const statusOptions = STATUS_FILTERS.map((value) => ({ value, label: STATUS_FILTER_LABELS[value] }))
const currencyOptions = computed(() => {
  const used = new Set(ledger.planViews.map((view) => view.item.currency))
  return CURRENCIES.filter((value) => used.has(value)).map((value) => ({ value, label: CURRENCY_LABELS[value] }))
})
const brandOptions = computed(() => distinctBrands(ledger.planViews).map((value) => ({ value, label: value })))

function reset(): void {
  filter.value = { ...EMPTY_PLAN_FILTER, query: filter.value.query }
}
</script>

<template>
  <BaseSheet :open="open" title="排序与筛选" @close="emit('close')">
    <section class="block">
      <h3>排序方式</h3>
      <ChipGroup v-model="sort" label="排序方式" :options="sortOptions" />
      <p v-if="sort === 'AMOUNT'" class="foot muted">不同币种分开排列，从高到低。</p>
    </section>
    <section class="block">
      <h3>状态</h3>
      <ChipGroup v-model="status" label="状态" :options="statusOptions" clearable />
    </section>
    <section v-if="currencyOptions.length > 1" class="block">
      <h3>币种</h3>
      <ChipGroup v-model="currency" label="币种" :options="currencyOptions" clearable />
    </section>
    <section v-if="brandOptions.length > 0" class="block">
      <h3>品牌</h3>
      <ChipGroup v-model="brand" label="品牌" :options="brandOptions" clearable />
    </section>
    <div class="actions">
      <button type="button" class="button" @click="reset">清除筛选</button>
      <button type="button" class="button button--primary" @click="emit('close')">查看 {{ resultCount }} 件</button>
    </div>
  </BaseSheet>
</template>

<style scoped>
.block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  margin-bottom: 20px;
}

.block h3 {
  color: var(--text-2);
  font-size: var(--fs-foot);
  font-weight: 550;
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1.4fr;
  gap: 10px;
}
</style>

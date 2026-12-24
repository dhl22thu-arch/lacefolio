<script setup lang="ts">
import type { ImpactRow } from '@/domain/item'
import { IMPACT_LABELS } from '@/domain/labels'
import type { Currency } from '@/domain/types'
import MoneyText from './MoneyText.vue'

/** Amounts before and after a change, so the effect is visible before saving. */
defineProps<{ rows: ImpactRow[]; currency: Currency }>()
</script>

<template>
  <dl class="impact">
    <div v-for="row in rows" :key="row.key" class="impact__row">
      <dt>{{ IMPACT_LABELS[row.key] }}</dt>
      <dd>
        <span class="impact__before"
          ><span class="sr-only">由</span><MoneyText :amount="row.before" :currency="currency"
        /></span>
        <span aria-hidden="true" class="impact__arrow">→</span>
        <span class="impact__after"
          ><span class="sr-only">变为</span><MoneyText :amount="row.after" :currency="currency"
        /></span>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.impact {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--sunken);
  font-size: var(--fs-sub);
}

.impact__row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 2px 12px;
}

dt {
  color: var(--text-2);
}

dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: flex-end;
  gap: 0 6px;
  margin-left: auto;
}

.impact__before,
.impact__arrow {
  color: var(--text-2);
}

.impact__after {
  font-weight: 650;
}
</style>

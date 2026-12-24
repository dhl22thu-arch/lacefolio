<script setup lang="ts">
import { computed } from 'vue'
import MoneyText from '@/components/MoneyText.vue'
import type { ItemFinance } from '@/domain/finance'
import { balanceName, openBalanceLabel } from '@/domain/labels'

/** The balance as it follows from the values typed so far. */
const props = defineProps<{ finance: ItemFinance }>()

const terms = computed(() => ({ deposit: props.finance.deposit.due }))
const hasPayments = computed(() => props.finance.balance.net > 0)
const hasSeparateFees = computed(() => props.finance.fees.length > 0)
</script>

<template>
  <section class="preview card" aria-label="金额预览" aria-live="polite">
    <p class="preview__label">应付{{ balanceName(terms) }}</p>
    <p class="preview__amount">
      <MoneyText :amount="finance.contractBalance" :currency="finance.currency" size="hero" />
    </p>
    <p v-if="finance.contractBalance === 0" class="preview__hint">无需补尾款</p>
    <dl class="preview__rows">
      <div>
        <dt>计划总价</dt>
        <dd><MoneyText :amount="finance.planTotal" :currency="finance.currency" /></dd>
      </div>
      <div>
        <dt>约定定金</dt>
        <dd><MoneyText :amount="finance.deposit.due" :currency="finance.currency" /></dd>
      </div>
      <div v-if="hasSeparateFees">
        <dt>预计总花费</dt>
        <dd><MoneyText :amount="finance.expectedCost" :currency="finance.currency" /></dd>
      </div>
      <div v-if="hasPayments">
        <dt>{{ openBalanceLabel(terms) }}</dt>
        <dd><MoneyText :amount="finance.balance.open" :currency="finance.currency" /></dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.preview {
  padding: 14px 16px;
}

.preview__label,
.preview__hint {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.preview__rows {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--stitch);
  font-size: var(--fs-sub);
}

.preview__rows > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 12px;
}

.preview__rows dt {
  color: var(--text-2);
}

.preview__rows dd {
  margin-left: auto;
}
</style>

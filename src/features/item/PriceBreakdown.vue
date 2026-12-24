<script setup lang="ts">
import { computed } from 'vue'
import MoneyText from '@/components/MoneyText.vue'
import { balanceName, FEE_MODE_LABELS, feeName } from '@/domain/labels'
import type { ItemView } from '@/domain/selectors'

/** How the totals are made up. Fees that are already included are listed but never added. */
const props = defineProps<{ view: ItemView }>()

const item = computed(() => props.view.item)
const finance = computed(() => props.view.finance)
const feesBy = computed(() => ({
  bundled: item.value.fees.filter((fee) => fee.mode === 'BUNDLED'),
  separate: item.value.fees.filter((fee) => fee.mode === 'SEPARATE'),
  included: item.value.fees.filter((fee) => fee.mode === 'INCLUDED'),
}))
</script>

<template>
  <dl class="breakdown card card--padded">
    <div>
      <dt>商品总价</dt>
      <dd><MoneyText :amount="finance.price" :currency="item.currency" /></dd>
    </div>
    <div v-for="fee in feesBy.included" :key="fee.id" class="is-quiet">
      <dt>其中{{ feeName(fee) }}（{{ FEE_MODE_LABELS.INCLUDED }}）</dt>
      <dd><MoneyText :amount="fee.amount" :currency="item.currency" /></dd>
    </div>
    <div v-for="fee in feesBy.bundled" :key="fee.id">
      <dt>{{ feeName(fee) }}（{{ FEE_MODE_LABELS.BUNDLED }}）</dt>
      <dd>+ <MoneyText :amount="fee.amount" :currency="item.currency" /></dd>
    </div>
    <div class="is-total">
      <dt>计划总价</dt>
      <dd>
        <MoneyText :amount="finance.planTotal" :currency="item.currency" />
        <span v-if="finance.planTotal === null && finance.planTotalKnown > 0" class="known"
          >已知部分 <MoneyText :amount="finance.planTotalKnown" :currency="item.currency"
        /></span>
      </dd>
    </div>
    <div>
      <dt>约定定金</dt>
      <dd>− <MoneyText :amount="finance.deposit.due" :currency="item.currency" /></dd>
    </div>
    <div class="is-total">
      <dt>应付{{ balanceName(item) }}</dt>
      <dd><MoneyText :amount="finance.contractBalance" :currency="item.currency" /></dd>
    </div>
    <template v-if="feesBy.separate.length > 0">
      <div v-for="fee in feesBy.separate" :key="fee.id">
        <dt>{{ feeName(fee) }}（{{ FEE_MODE_LABELS.SEPARATE }}）</dt>
        <dd><MoneyText :amount="fee.amount" :currency="item.currency" /></dd>
      </div>
      <div class="is-total">
        <dt>预计总花费</dt>
        <dd>
          <MoneyText :amount="finance.expectedCost" :currency="item.currency" />
          <span v-if="finance.expectedCost === null && finance.expectedCostKnown > 0" class="known"
            >已知部分 <MoneyText :amount="finance.expectedCostKnown" :currency="item.currency"
          /></span>
        </dd>
      </div>
    </template>
  </dl>
</template>

<style scoped>
.breakdown {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 9px;
  font-size: var(--fs-sub);
}

.breakdown > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0 12px;
}

.breakdown dt {
  color: var(--text-2);
}

.breakdown dd {
  margin-left: auto;
  text-align: right;
}

.breakdown .is-quiet dd {
  color: var(--text-2);
}

.breakdown .is-total {
  padding-bottom: 9px;
  border-bottom: 1px dashed var(--stitch);
  font-weight: 650;
}

.breakdown .is-total:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.breakdown .is-total dt {
  color: var(--text);
}

.known {
  display: block;
  color: var(--text-2);
  font-size: var(--fs-foot);
  font-weight: 400;
}
</style>

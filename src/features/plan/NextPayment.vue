<script setup lang="ts">
import { computed } from 'vue'
import MoneyText from '@/components/MoneyText.vue'
import { clearBalanceText, countdownText } from '@/domain/labels'
import type { ItemView } from '@/domain/selectors'
import { deadlineText, primaryFigure } from './presentation'

/** The next amount and its deadline: the two things this app exists for. */
const props = defineProps<{ view: ItemView }>()

const figure = computed(() => primaryFigure(props.view))
const balanceOpen = computed(() => props.view.finance.balance.open !== 0)
const tone = computed(() => {
  switch (props.view.urgency.level) {
    case 'OVERDUE':
      return 'danger'
    case 'TODAY':
    case 'UPCOMING':
    case 'VERIFY':
      return 'warning'
    default:
      return 'plain'
  }
})
</script>

<template>
  <div class="next">
    <p class="next__label">{{ figure.label }}</p>
    <p class="next__amount"><MoneyText :amount="figure.amount" :currency="view.item.currency" size="hero" /></p>
    <p v-if="balanceOpen" class="next__deadline" :class="`next__deadline--${tone}`">
      <span>{{ deadlineText(view) }}</span>
      <strong v-if="view.item.deadline !== null">{{ countdownText(view.urgency) }}</strong>
    </p>
    <p v-else class="next__deadline">{{ clearBalanceText(view.finance) }}</p>
  </div>
</template>

<style scoped>
.next__label {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.next__amount {
  margin-top: 1px;
}

.next__deadline {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  margin-top: 4px;
  color: var(--text);
  font-size: var(--fs-sub);
  font-variant-numeric: tabular-nums;
}

.next__deadline strong {
  font-weight: 650;
}

.next__deadline--danger strong {
  color: var(--danger);
}

.next__deadline--warning strong {
  color: var(--warning);
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import PaidOfDue from '@/components/PaidOfDue.vue'
import { payableLines, type PayableLine } from '@/domain/finance'
import { targetName, UNKNOWN_AMOUNT } from '@/domain/labels'
import { reallocatableAmount } from '@/domain/ledger'
import { formatMoney } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import { targetKey } from '@/domain/types'
import { useUiStore } from '@/stores/ui'

/** Every payable with what was paid and what is due; open ones can be recorded right here. */
const props = defineProps<{ view: ItemView }>()
const ui = useUiStore()

const item = computed(() => props.view.item)
const lines = computed(() => payableLines(props.view.finance).filter((line) => line.due !== 0 || line.net !== 0))

function stateText(line: PayableLine): string {
  if (!props.view.finance.collectible) return line.net > 0 ? '保留已付金额' : '未付款'
  if (line.excess) return `多付 ${formatMoney(line.excess, item.value.currency)}`
  if (line.open === null) return `金额${UNKNOWN_AMOUNT}`
  return line.open > 0 ? `还差 ${formatMoney(line.open, item.value.currency)}` : '已付清'
}

const canRecord = (line: PayableLine) => props.view.finance.collectible && line.open !== 0
const canReallocate = (line: PayableLine) =>
  Boolean(line.excess) && lines.value.some((other) => reallocatableAmount(item.value, line.target, other.target) > 0)
</script>

<template>
  <ul class="list">
    <li v-for="line in lines" :key="targetKey(line.target)" class="payable">
      <div class="payable__main">
        <p class="payable__name">
          {{ targetName(item, line.target) }}
          <span class="payable__state" :class="{ 'is-open': line.open !== 0, 'is-excess': line.excess }">{{
            stateText(line)
          }}</span>
        </p>
        <p class="payable__amount">
          <span class="payable__caption">已付 / 应付</span>
          <PaidOfDue :paid="line.net" :due="line.due" :currency="item.currency" />
        </p>
      </div>
      <button
        v-if="canRecord(line)"
        type="button"
        class="button button--soft button--small"
        :aria-label="`记录${targetName(item, line.target)}`"
        @click="ui.openSheet({ kind: 'PAYMENT', itemId: item.id, target: line.target })"
      >
        记录
      </button>
      <button
        v-else-if="canReallocate(line)"
        type="button"
        class="button button--soft button--small"
        @click="ui.openSheet({ kind: 'REALLOCATION', itemId: item.id, from: line.target })"
      >
        <AppIcon name="swap" :size="18" />转移
      </button>
    </li>
  </ul>
</template>

<style scoped>
.payable {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 66px;
  padding: 10px 16px;
}

.payable__main {
  flex: 1;
  min-width: 0;
}

.payable__name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-weight: 600;
}

.payable__state {
  color: var(--success);
  font-size: var(--fs-foot);
  font-variant-numeric: tabular-nums;
}

.payable__state.is-open {
  color: var(--accent-text);
}

.payable__state.is-excess {
  color: var(--warning);
}

.payable__amount {
  display: flex;
  flex-wrap: wrap;
  gap: 0 8px;
  margin-top: 1px;
  font-size: var(--fs-sub);
}

.payable__caption {
  color: var(--text-2);
}
</style>

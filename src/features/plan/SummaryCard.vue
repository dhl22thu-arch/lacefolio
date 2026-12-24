<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import { totalsEntries, type MetricKey } from '@/domain/selectors'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'
import { METRIC_LABELS } from './presentation'

const ledger = useLedgerStore()
const settings = useSettingsStore()

const METRICS: { key: MetricKey; path: string }[] = [
  { key: 'MONTH_DUE', path: '/totals/month-due' },
  { key: 'OVERDUE', path: '/totals/overdue' },
  { key: 'DEPOSIT_PAID', path: '/totals/deposit-paid' },
  { key: 'BALANCE_PAID', path: '/totals/balance-paid' },
]

/** An empty total is a real zero. It is shown in the only currency in use, or the default one. */
const zeroCurrency = computed(() => {
  const used = [...new Set(ledger.planViews.map((view) => view.item.currency))]
  return used.length === 1 && used[0] ? used[0] : settings.preferences.defaultCurrency
})

const cells = computed(() =>
  METRICS.map(({ key, path }) => {
    const metric = ledger.metrics[key]
    const totals = totalsEntries(metric.totals)
    return {
      key,
      path,
      label: METRIC_LABELS[key],
      totals: totals.length > 0 ? totals : [{ currency: zeroCurrency.value, amount: 0 }],
      empty: totals.length === 0,
      unknown: metric.unknown.length,
    }
  }),
)
</script>

<template>
  <section class="summary" aria-label="金额汇总">
    <div class="summary__grid">
      <RouterLink
        v-for="cell in cells"
        :key="cell.key"
        :to="cell.path"
        class="summary__cell"
        :class="{ 'summary__cell--danger': cell.key === 'OVERDUE' && !cell.empty, 'is-empty': cell.empty }"
      >
        <span class="summary__label">
          {{ cell.label }}
          <AppIcon name="chevronRight" :size="13" />
        </span>
        <span v-for="total in cell.totals" :key="total.currency" class="summary__amount">
          <MoneyText :amount="total.amount" :currency="total.currency" size="large" />
        </span>
        <span v-if="cell.unknown > 0" class="summary__unknown">另有 {{ cell.unknown }} 件金额待确认</span>
      </RouterLink>
    </div>
    <p v-if="ledger.missing.price.length + ledger.missing.deadline.length > 0" class="summary__missing">
      <RouterLink v-if="ledger.missing.price.length > 0" to="/totals/missing-price" class="summary__chip">
        <AppIcon name="question" :size="16" />价格待公布 {{ ledger.missing.price.length }} 件
      </RouterLink>
      <RouterLink v-if="ledger.missing.deadline.length > 0" to="/totals/missing-deadline" class="summary__chip">
        <AppIcon name="calendar" :size="16" />未定截止日 {{ ledger.missing.deadline.length }} 件
      </RouterLink>
    </p>
  </section>
</template>

<style scoped>
/* The scalloped lower edge is the one decorative detail of the app: a strip of lace. */
.summary {
  --scallop: 7px;

  position: relative;
  margin-bottom: var(--scallop);
  padding: 4px 0;
  border-radius: var(--radius-card) var(--radius-card) 4px 4px;
  background: var(--surface);
  filter: drop-shadow(0 1px 1px rgba(84, 56, 62, 0.07)) drop-shadow(0 6px 12px rgba(84, 56, 62, 0.05));
}

.summary::after {
  position: absolute;
  top: calc(100% - 1px);
  right: 0;
  left: 0;
  height: var(--scallop);
  background: radial-gradient(circle at 50% 0, var(--surface) calc(var(--scallop) - 0.6px), transparent var(--scallop))
    0 0 / calc(var(--scallop) * 2) var(--scallop) round;
  content: '';
}

.summary__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.summary__cell {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 74px;
  padding: 12px 8px 12px 16px;
}

.summary__cell:nth-child(even) {
  border-left: 1px dashed var(--stitch);
}

.summary__cell:nth-child(n + 3) {
  border-top: 1px dashed var(--stitch);
}

.summary__cell:active {
  opacity: 0.6;
}

.summary__cell:focus-visible {
  outline-offset: -3px;
  border-radius: 14px;
}

.summary__label {
  display: flex;
  align-items: center;
  gap: 1px;
  margin-bottom: 3px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.summary__amount {
  line-height: 1.35;
}

.summary__cell--danger .summary__amount {
  color: var(--danger);
}

.is-empty .summary__amount {
  color: var(--text-3);
}

.summary__unknown {
  margin-top: 2px;
  color: var(--text-2);
  font-size: var(--fs-caption);
}

.summary__missing {
  display: flex;
  flex-wrap: wrap;
  gap: 0 18px;
  padding: 0 16px;
  border-top: 1px dashed var(--stitch);
}

.summary__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: var(--touch);
  color: var(--accent-text);
  font-size: var(--fs-foot);
  font-variant-numeric: tabular-nums;
}
</style>

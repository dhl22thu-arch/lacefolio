<script setup lang="ts">
import { computed } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import MoneyText from '@/components/MoneyText.vue'
import NavBar from '@/components/NavBar.vue'
import { formatShortDate } from '@/domain/dates'
import { countdownText, LIFECYCLE_LABELS, UNKNOWN_AMOUNT } from '@/domain/labels'
import { totalsEntries, type ItemView, type MetricKey } from '@/domain/selectors'
import PlanRow from '@/features/plan/PlanRow.vue'
import { METRIC_LABELS } from '@/features/plan/presentation'
import { goBack } from '@/router'
import { useLedgerStore } from '@/stores/ledger'

/** The exact records behind a total of the summary, or behind one of the two missing counts. */
const props = defineProps<{ metric: string }>()
const ledger = useLedgerStore()

const METRICS: Record<string, { key: MetricKey; explanation: string }> = {
  'month-due': {
    key: 'MONTH_DUE',
    explanation: '截止日在本月、还没补完的尾款，包含本月已经逾期的部分，因此和“已逾期金额”会有重叠，请不要相加。',
  },
  overdue: { key: 'OVERDUE', explanation: '所有月份里已经过了截止日、还没补完的尾款。' },
  'deposit-paid': { key: 'DEPOSIT_PAID', explanation: '历史定金净额：付款减去退款，包含已取消订单里没有退回的部分。' },
  'balance-paid': { key: 'BALANCE_PAID', explanation: '历史尾款净额：付款减去退款，包含已取消订单里没有退回的部分。' },
}

const metric = computed(() => {
  const entry = METRICS[props.metric]
  return entry ? { ...entry, data: ledger.metrics[entry.key] } : null
})
const missing = computed(() =>
  props.metric === 'missing-deadline'
    ? { title: '未定截止日', explanation: '这些计划还有尾款没补，但没有填写截止日，所以不会提醒。', views: ledger.missing.deadline }
    : { title: '价格待公布', explanation: '这些计划的商品总价还没有填写，尾款和总额会显示为待确认。', views: ledger.missing.price },
)
const title = computed(() => (metric.value ? METRIC_LABELS[metric.value.key] : missing.value.title))

/** Largest first within each currency; different currencies are never compared. */
const groups = computed(() =>
  totalsEntries(metric.value?.data.totals ?? {}).map((total) => ({
    ...total,
    contributions: (metric.value?.data.contributions ?? [])
      .filter(({ view }) => view.item.currency === total.currency)
      .sort((a, b) => b.amount - a.amount),
  })),
)

function noteFor(view: ItemView): string[] {
  const { item, urgency } = view
  if (metric.value && ['DEPOSIT_PAID', 'BALANCE_PAID'].includes(metric.value.key)) return [LIFECYCLE_LABELS[item.lifecycle]]
  if (item.deadline === null) return ['未定截止日']
  return [`${formatShortDate(item.deadline, urgency.today)}截止`, countdownText(urgency)]
}
</script>

<template>
  <div class="page">
    <NavBar :title="title" back="返回" @back="goBack('/')" />

    <template v-if="metric">
      <section v-for="group in groups" :key="group.currency" class="total">
        <p class="total__amount"><MoneyText :amount="group.amount" :currency="group.currency" size="hero" /></p>
        <p class="total__count">{{ group.contributions.length }} 件记录</p>
        <div class="list">
          <PlanRow
            v-for="{ view, amount } in group.contributions"
            :key="view.item.id"
            :view="view"
            :note="noteFor(view)"
            :amount="amount"
          />
        </div>
      </section>
      <EmptyState v-if="groups.length === 0 && metric.data.unknown.length === 0" title="目前没有相关记录" text="有符合条件的记录后，会在这里逐条列出。" />
      <section v-if="metric.data.unknown.length > 0" class="section">
        <h2 class="group-title">金额{{ UNKNOWN_AMOUNT }}，没有计入合计</h2>
        <div class="list">
          <PlanRow v-for="view in metric.data.unknown" :key="view.item.id" :view="view" :note="noteFor(view)" with-action />
        </div>
      </section>
      <p class="group-note">{{ metric.explanation }}</p>
    </template>

    <template v-else>
      <div v-if="missing.views.length > 0" class="list first">
        <PlanRow v-for="view in missing.views" :key="view.item.id" :view="view" :note="noteFor(view)" />
      </div>
      <EmptyState v-else title="都已经填好了" text="没有需要补充的记录。" />
      <p v-if="missing.views.length > 0" class="group-note">{{ missing.explanation }}</p>
    </template>
  </div>
</template>

<style scoped>
.total {
  margin: 12px 0 24px;
}

.total__amount {
  margin: 0 4px;
}

.total__count {
  margin: 2px 4px 12px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.first {
  margin-top: 12px;
}
</style>

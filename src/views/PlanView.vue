<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import AppNotices from '@/components/AppNotices.vue'
import EmptyState from '@/components/EmptyState.vue'
import HeaderActions from '@/components/HeaderActions.vue'
import NavBar from '@/components/NavBar.vue'
import SearchField from '@/components/SearchField.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { formatShortDate } from '@/domain/dates'
import { CURRENCY_LABELS } from '@/domain/labels'
import {
  bucketOf,
  EMPTY_PLAN_FILTER,
  filterPlans,
  planSections,
  STATUS_FILTER_LABELS,
  type ItemView,
  type PlanFilter,
  type PlanSection,
} from '@/domain/selectors'
import type { Currency } from '@/domain/types'
import PlanCard from '@/features/plan/PlanCard.vue'
import PlanFilterSheet from '@/features/plan/PlanFilterSheet.vue'
import PlanRow from '@/features/plan/PlanRow.vue'
import PlanTimeline from '@/features/plan/PlanTimeline.vue'
import SummaryCard from '@/features/plan/SummaryCard.vue'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'

const ledger = useLedgerStore()
const settings = useSettingsStore()

const filter = ref<PlanFilter>({ ...EMPTY_PLAN_FILTER })
const filterOpen = ref(false)

const query = computed({
  get: () => filter.value.query,
  set: (value) => {
    filter.value = { ...filter.value, query: value }
  },
})
const activeFilters = computed(() => {
  const { status, currency, brand } = filter.value
  return [
    ...(status ? [{ key: 'status' as const, label: STATUS_FILTER_LABELS[status] }] : []),
    ...(currency ? [{ key: 'currency' as const, label: CURRENCY_LABELS[currency] }] : []),
    ...(brand ? [{ key: 'brand' as const, label: brand }] : []),
  ]
})
const narrowed = computed(() => activeFilters.value.length > 0 || filter.value.query.trim() !== '')

const results = computed(() => filterPlans(ledger.planViews, filter.value))
const sections = computed(() => planSections(results.value, settings.preferences.planSort))
/** The timeline replaces the open groups only; finished records keep their folded lists. */
const finished = computed(() => sections.value.filter((section) => section.collapsible))
const open = computed(() => sections.value.filter((section) => !section.collapsible))
const hasTimeline = computed(() => results.value.some((view) => !['SETTLED', 'CANCELLED'].includes(bucketOf(view))))

const viewOptions = [
  { value: 'LIST' as const, label: '列表' },
  { value: 'TIMELINE' as const, label: '时间线' },
]

function sectionTitle(section: PlanSection): string {
  const currency = section.key.startsWith('currency-') ? (section.title as Currency) : null
  return currency ? CURRENCY_LABELS[currency] : section.title
}

function finishedNote({ item, urgency }: ItemView): string[] {
  if (item.lifecycle === 'CANCELLED') {
    return item.cancelledDate ? [`${formatShortDate(item.cancelledDate, urgency.today)}取消`, '已付净额'] : ['已付净额']
  }
  return [item.lifecycle === 'OWNED' ? '已入衣橱' : '等待收货', '共付']
}

function clearFilter(key: 'status' | 'currency' | 'brand'): void {
  filter.value = { ...filter.value, [key]: null }
}
</script>

<template>
  <div class="page page--tabbed">
    <NavBar title="定尾计划" large>
      <template #actions><HeaderActions /></template>
    </NavBar>
    <AppNotices />

    <EmptyState
      v-if="ledger.planViews.length === 0"
      title="还没有定尾计划"
      text="记下定金和尾款截止日，这里会告诉你接下来该补哪一笔、还差多少。"
    >
      <RouterLink to="/new/plan" class="button button--primary button--block">
        <AppIcon name="plus" :size="20" />添加第一条计划
      </RouterLink>
      <RouterLink to="/backup/restore" class="button button--block">
        <AppIcon name="restore" :size="20" />从备份恢复
      </RouterLink>
    </EmptyState>

    <template v-else>
      <SummaryCard />

      <div class="toolbar">
        <SearchField v-model="query" placeholder="搜索裙名、品牌、标签" />
        <button
          type="button"
          class="toolbar__filter"
          :class="{ 'is-active': activeFilters.length > 0 }"
          :aria-label="activeFilters.length > 0 ? `排序与筛选，已启用 ${activeFilters.length} 项` : '排序与筛选'"
          @click="filterOpen = true"
        >
          <AppIcon name="filter" />
        </button>
      </div>
      <SegmentedControl
        class="switcher"
        :model-value="settings.preferences.planView"
        :options="viewOptions"
        label="显示方式"
        @update:model-value="settings.setPreference('planView', $event)"
      />
      <div v-if="activeFilters.length > 0" class="chips active-filters">
        <button
          v-for="entry in activeFilters"
          :key="entry.key"
          type="button"
          class="chip"
          aria-pressed="true"
          :aria-label="`取消筛选：${entry.label}`"
          @click="clearFilter(entry.key)"
        >
          {{ entry.label }}<AppIcon name="close" :size="14" />
        </button>
      </div>

      <EmptyState v-if="results.length === 0" compact title="没有符合条件的计划" text="换个关键词，或者清除筛选条件再看看。">
        <button type="button" class="button button--block" @click="filter = { ...EMPTY_PLAN_FILTER }">清除全部条件</button>
      </EmptyState>

      <PlanTimeline
        v-if="settings.preferences.planView === 'TIMELINE' && hasTimeline"
        :views="results"
        :today="ledger.today"
      />
      <template v-else-if="settings.preferences.planView === 'LIST'">
        <section v-for="section in open" :key="section.key" class="section">
          <h2 class="section-title" :class="{ 'section-title--danger': section.tone === 'danger' }">
            {{ sectionTitle(section) }}
            <span class="section-title__count">{{ section.views.length }} 件</span>
          </h2>
          <div class="stack">
            <PlanCard v-for="view in section.views" :key="view.item.id" :view="view" />
          </div>
        </section>
      </template>

      <details v-for="section in finished" :key="`${section.key}-${narrowed}`" class="finished" :open="narrowed">
        <summary class="finished__title">
          <span>{{ sectionTitle(section) }}</span>
          <span class="section-title__count">{{ section.views.length }} 件</span>
          <AppIcon name="chevronDown" :size="20" class="finished__chevron" />
        </summary>
        <div class="list">
          <PlanRow
            v-for="view in section.views"
            :key="view.item.id"
            :view="view"
            :note="finishedNote(view)"
            :amount="view.finance.netPaid"
            with-action
          />
        </div>
      </details>
    </template>

    <PlanFilterSheet
      v-model="filter"
      :open="filterOpen"
      :result-count="results.length"
      @close="filterOpen = false"
    />
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  gap: 10px;
  margin-top: 18px;
}

.toolbar__filter {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--touch);
  height: var(--touch);
  border-radius: 50%;
  background: var(--sunken);
  color: var(--text-2);
}

.toolbar__filter.is-active {
  background: var(--accent);
  color: var(--on-accent);
}

.switcher {
  margin-top: 10px;
}

.active-filters {
  margin-top: 12px;
}

.section-title--danger {
  color: var(--danger);
}

.finished {
  margin-top: 22px;
}

.finished__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--touch);
  padding: 0 4px;
  font-size: var(--fs-headline);
  font-weight: 650;
  list-style: none;
  cursor: pointer;
}

.finished__title::-webkit-details-marker {
  display: none;
}

.finished__chevron {
  margin-left: auto;
  color: var(--text-2);
  transition: transform 220ms var(--ease);
}

.finished[open] .finished__chevron {
  transform: rotate(180deg);
}
</style>

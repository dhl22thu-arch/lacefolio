<script setup lang="ts">
import { computed } from 'vue'
import { toDayNumber, weekdayLabel } from '@/domain/dates'
import { countdownText } from '@/domain/labels'
import { planTimeline, type ItemView } from '@/domain/selectors'
import type { LocalDate } from '@/domain/types'
import PlanRow from './PlanRow.vue'
import { primaryFigure } from './presentation'

const props = defineProps<{ views: ItemView[]; today: LocalDate }>()

const groups = computed(() => planTimeline(props.views))

function dayLabel(date: LocalDate): { day: string; month: string; weekday: string; year: string | null } {
  const [year = '', month = '', day = ''] = date.split('-')
  return {
    day: String(Number(day)),
    month: `${Number(month)}月`,
    weekday: weekdayLabel(date),
    year: props.today.startsWith(year) ? null : year,
  }
}

function noteFor(view: ItemView): string[] {
  const { label } = primaryFigure(view)
  const counting = view.item.deadline !== null && view.urgency.level !== 'CLEAR'
  return counting ? [label, countdownText(view.urgency)] : [label]
}

function toneFor(view: ItemView): 'plain' | 'danger' | 'warning' {
  if (view.urgency.level === 'OVERDUE') return 'danger'
  return ['TODAY', 'UPCOMING', 'VERIFY'].includes(view.urgency.level) ? 'warning' : 'plain'
}
</script>

<template>
  <section v-for="group in groups" :key="group.bucket" class="section timeline">
    <h2 class="section-title" :class="{ 'timeline__title--danger': group.bucket === 'OVERDUE' }">{{ group.title }}</h2>
    <ol class="timeline__days">
      <li v-for="day in group.days" :key="day.date === null ? 'none' : toDayNumber(day.date)" class="timeline__day">
        <p v-if="day.date !== null" class="timeline__date">
          <span class="timeline__number">{{ dayLabel(day.date).day }}</span>
          <span>{{ dayLabel(day.date).month }}</span>
          <span>{{ dayLabel(day.date).weekday }}</span>
          <span v-if="dayLabel(day.date).year">{{ dayLabel(day.date).year }}</span>
        </p>
        <div class="list timeline__cards">
          <PlanRow
            v-for="view in day.views"
            :key="view.item.id"
            :view="view"
            :note="noteFor(view)"
            :note-tone="toneFor(view)"
            :amount="primaryFigure(view).amount"
            with-action
          />
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.timeline__title--danger {
  color: var(--danger);
}

.timeline__days {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

.timeline__day {
  display: flex;
  gap: 8px;
}

.timeline__date {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: none;
  align-content: start;
  justify-items: center;
  width: 44px;
  padding-top: 12px;
  color: var(--text-2);
  font-size: var(--fs-caption);
  line-height: 1.4;
}

.timeline__number {
  color: var(--text);
  font-family: var(--font-number);
  font-size: 1.5rem;
  font-weight: 650;
  line-height: 1.1;
}

.timeline__cards {
  flex: 1;
  min-width: 0;
}
</style>

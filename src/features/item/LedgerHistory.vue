<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import { formatDate } from '@/domain/dates'
import { targetName } from '@/domain/labels'
import type { ItemView } from '@/domain/selectors'
import type { LedgerEntry } from '@/domain/types'
import { useUiStore } from '@/stores/ui'

/** Complete payment and refund history, newest first. Voided entries stay listed. */
const props = defineProps<{ view: ItemView }>()
const ui = useUiStore()

const entries = computed(() =>
  props.view.item.ledger
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
)

function noteFor(entry: LedgerEntry): string {
  return [
    formatDate(entry.date),
    entry.voidedAt ? '已作废' : '',
    entry.reallocation ? '多付转移' : '',
    entry.replacesId ? '更正后' : '',
    entry.note,
  ]
    .filter(Boolean)
    .join(' · ')
}
</script>

<template>
  <ul v-if="entries.length > 0" class="list">
    <li v-for="entry in entries" :key="entry.id">
      <button
        type="button"
        class="row history"
        :class="{ 'is-void': entry.voidedAt }"
        @click="ui.openSheet({ kind: 'ENTRY', itemId: view.item.id, entryId: entry.id })"
      >
        <AppIcon :name="entry.voidedAt ? 'ban' : entry.type === 'PAYMENT' ? 'check' : 'undo'" :size="20" class="row__icon" />
        <span class="row__main">
          <span class="row__title">{{ targetName(view.item, entry.target) }}{{ entry.type === 'PAYMENT' ? '付款' : '退款' }}</span>
          <span class="row__hint history__note">{{ noteFor(entry) }}</span>
        </span>
        <span class="history__amount">
          <MoneyText :amount="entry.type === 'PAYMENT' ? entry.amount : -entry.amount" :currency="view.item.currency" />
        </span>
        <AppIcon name="chevronRight" :size="16" class="row__chevron" />
      </button>
    </li>
  </ul>
  <p v-else class="card card--padded muted">还没有付款记录。</p>
</template>

<style scoped>
.history__note {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.history__amount {
  flex: none;
  font-weight: 600;
}

.is-void .row__title,
.is-void .history__amount,
.is-void .row__icon {
  color: var(--text-2);
}

.is-void .history__amount {
  text-decoration: line-through;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import PhotoImage from '@/components/PhotoImage.vue'
import type { ItemView } from '@/domain/selectors'
import type { Minor } from '@/domain/types'
import { useQuickActions } from './presentation'

/** One-line version of a record for finished groups, the timeline and the lists behind a total. */
const props = defineProps<{
  view: ItemView
  /** Short facts below the name; each one stays on one line. */
  note?: string[]
  noteTone?: 'plain' | 'danger' | 'warning'
  /** `undefined` hides the amount; `null` means it is unknown. */
  amount?: Minor | null
  withAction?: boolean
}>()

const quickActionFor = useQuickActions()
const action = computed(() => (props.withAction ? quickActionFor(props.view) : null))
</script>

<template>
  <div class="entry">
    <PhotoImage class="entry__photo" :photo-id="view.item.photoIds[0] ?? null" />
    <div class="entry__main">
      <p class="entry__name">
        <RouterLink :to="`/items/${view.item.id}`" class="entry__link">{{ view.item.name }}</RouterLink>
      </p>
      <p v-if="note?.length" class="entry__note" :class="`entry__note--${noteTone ?? 'plain'}`">
        <span v-for="part in note" :key="part">{{ part }}</span>
      </p>
      <p v-if="amount !== undefined" class="entry__amount">
        <MoneyText :amount="amount" :currency="view.item.currency" />
      </p>
    </div>
    <button v-if="action" type="button" class="entry__action button button--soft button--small" @click="action.run">
      {{ action.label }}
    </button>
    <AppIcon v-else name="chevronRight" :size="18" class="entry__chevron" />
  </div>
</template>

<style scoped>
.entry {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 14px;
}

.entry__photo {
  flex: none;
  width: 48px;
  height: 60px;
  border-radius: 10px;
}

.entry__photo :deep(.photo__note) {
  display: none;
}

.entry__main {
  flex: 1;
  min-width: 0;
}

.entry__name {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 600;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.entry__link::after {
  position: absolute;
  inset: 0;
  content: '';
}

.entry__link:focus-visible {
  outline: none;
}

.entry__link:focus-visible::after {
  outline: 3px solid var(--accent);
  outline-offset: -3px;
}

.entry__note {
  display: flex;
  flex-wrap: wrap;
  column-gap: 8px;
  margin-top: 1px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.entry__note--danger {
  color: var(--danger);
}

.entry__note--warning {
  color: var(--warning);
}

.entry__amount {
  margin-top: 2px;
  font-weight: 650;
}

.entry__action {
  position: relative;
  z-index: 1;
  flex: none;
}

.entry__chevron {
  color: var(--text-3);
}
</style>

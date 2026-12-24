<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import { RESTOCK_LABELS } from '@/domain/labels'
import { RESTOCK_STATUSES, type RestockStatus } from '@/domain/types'

/** Compact filter that opens the system's own menu. `null` shows everything. */
const model = defineModel<RestockStatus | null>({ required: true })
</script>

<template>
  <span class="chip filter" :class="{ 'filter--active': model !== null }">
    <span aria-hidden="true">再贩计划</span>
    <span class="filter__value" aria-hidden="true">{{ model === null ? '全部' : RESTOCK_LABELS[model] }}</span>
    <AppIcon name="chevronDown" :size="16" />
    <!-- Invisible, but it covers the whole chip: every tap reaches the real control. -->
    <select v-model="model" class="filter__select" aria-label="再贩计划">
      <option :value="null">全部</option>
      <option v-for="status in RESTOCK_STATUSES" :key="status" :value="status">{{ RESTOCK_LABELS[status] }}</option>
    </select>
  </span>
</template>

<style scoped>
.filter {
  flex: none;
  padding-right: 10px;
}

.filter__value {
  color: var(--text);
  font-weight: 600;
}

.filter--active {
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--stitch);
  color: var(--accent-text);
}

.filter--active .filter__value {
  color: var(--accent-text);
}

.filter:has(:focus-visible) {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

/* As large as the touch area of a chip; form controls do not stretch between two edges by themselves. */
.filter__select {
  position: absolute;
  top: -4px;
  left: -4px;
  z-index: 1;
  width: calc(100% + 8px);
  height: calc(100% + 8px);
  opacity: 0;
  cursor: pointer;
}

.filter__select option {
  background: var(--surface);
  color: var(--text);
}
</style>

<script setup lang="ts">
import AppIcon from './AppIcon.vue'

const model = defineModel<string>({ required: true })
defineProps<{ placeholder: string }>()
</script>

<template>
  <div class="search" role="search">
    <AppIcon name="search" :size="20" />
    <input
      v-model="model"
      class="search__input"
      type="search"
      :placeholder="placeholder"
      :aria-label="placeholder"
      autocomplete="off"
      enterkeyhint="search"
      @keydown.enter="($event.target as HTMLElement).blur()"
    />
    <button v-if="model !== ''" type="button" class="search__clear" aria-label="清除搜索" @click="model = ''">
      <AppIcon name="close" :size="16" />
    </button>
  </div>
</template>

<style scoped>
.search {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: var(--touch);
  padding-left: 14px;
  border-radius: 22px;
  background: var(--sunken);
  color: var(--text-2);
}

.search:has(:focus-visible) {
  outline: 3px solid var(--accent);
}

.search__input {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  appearance: none;
}

.search__input:focus-visible {
  outline: none;
}

.search__input::-webkit-search-cancel-button {
  display: none;
}

.search__clear {
  display: grid;
  place-items: center;
  flex: none;
  width: var(--touch);
  height: var(--touch);
}
</style>

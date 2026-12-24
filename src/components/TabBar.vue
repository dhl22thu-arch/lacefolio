<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppIcon from './AppIcon.vue'
import type { IconName } from './icons'

const TABS: { to: string; label: string; icon: IconName; add: { to: string; label: string } }[] = [
  { to: '/', label: '定尾计划', icon: 'plan', add: { to: '/new/plan', label: '添加定尾计划' } },
  { to: '/wishlist', label: '心愿单', icon: 'heart', add: { to: '/new/wish', label: '添加心愿' } },
  { to: '/wardrobe', label: '我的衣橱', icon: 'hanger', add: { to: '/new/wardrobe', label: '添加到衣橱' } },
]

const route = useRoute()
const add = computed(() => (TABS.find((tab) => tab.to === route.path) ?? TABS[0]!).add)

/** Like in iOS apps, tapping the current tab returns to its top. */
function scrollToTop(to: string): void {
  if (to === route.path) window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="tabbar">
    <nav class="tabbar__capsule" aria-label="主导航">
      <RouterLink
        v-for="tab in TABS"
        :key="tab.to"
        :to="tab.to"
        replace
        class="tabbar__tab"
        exact-active-class="is-active"
        @click="scrollToTop(tab.to)"
      >
        <AppIcon :name="tab.icon" :size="25" />
        <span>{{ tab.label }}</span>
      </RouterLink>
    </nav>
    <RouterLink :to="add.to" class="tabbar__add" :aria-label="add.label">
      <AppIcon name="plus" :size="28" />
    </RouterLink>
  </div>
</template>

<style scoped>
.tabbar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 20;
  display: flex;
  justify-content: center;
  gap: 10px;
  padding: 0 16px max(14px, calc(var(--safe-bottom) - 8px));
  pointer-events: none;
}

:root[data-keyboard] .tabbar {
  visibility: hidden;
}

.tabbar__capsule,
.tabbar__add {
  border: 0.5px solid var(--glass-edge);
  box-shadow: var(--shadow-float);
  pointer-events: auto;
}

/*
 * Named for page transitions one by one: a name on the wrapper would isolate it from the page and
 * leave the glass without anything to blur.
 */
.tabbar__capsule {
  view-transition-name: tabbar;
  display: flex;
  flex: 1;
  max-width: 340px;
  height: var(--tabbar-height);
  padding: 4px;
  border-radius: 31px;
  background: var(--glass);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  backdrop-filter: blur(24px) saturate(180%);
}

.tabbar__tab {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  border-radius: 27px;
  color: var(--text-2);
  /* Fixed size: tab labels do not grow with the text size on iOS either. */
  font-size: 11px;
  font-weight: 550;
  line-height: 1.3;
  transition:
    color var(--fast) ease,
    background-color var(--fast) ease;
}

.tabbar__tab.is-active {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 650;
}

.tabbar__add {
  view-transition-name: tabbar-add;
  display: grid;
  place-items: center;
  flex: none;
  width: var(--tabbar-height);
  height: var(--tabbar-height);
  border-color: transparent;
  border-radius: 50%;
  background: var(--accent);
  color: var(--on-accent);
  transition: transform var(--fast) var(--ease);
}

.tabbar__add:active {
  transform: scale(0.94);
}
</style>

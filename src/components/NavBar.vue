<script setup lang="ts">
import { useScrolled } from '@/composables/scrolled'
import AppIcon from './AppIcon.vue'

/**
 * Sticky top bar. Tab pages use the large title, which shrinks once the page scrolls; pushed
 * pages use a centred title with a back button.
 */
withDefaults(defineProps<{ title: string; large?: boolean; back?: string | null }>(), { large: false, back: null })
const emit = defineEmits<{ back: [] }>()

const scrolled = useScrolled()
</script>

<template>
  <header class="bar" :class="{ 'bar--large': large, 'is-scrolled': scrolled }">
    <div class="bar__inner">
      <template v-if="large">
        <h1 class="bar__large-title" tabindex="-1" data-page-title>{{ title }}</h1>
        <div class="bar__actions"><slot name="actions" /></div>
      </template>
      <template v-else>
        <div class="bar__side">
          <slot name="leading">
            <button v-if="back !== null" type="button" class="bar__back" @click="emit('back')">
              <AppIcon name="back" :size="24" />
              <span>{{ back }}</span>
            </button>
          </slot>
        </div>
        <h1 class="bar__title" tabindex="-1" data-page-title>{{ title }}</h1>
        <div class="bar__side bar__side--end"><slot name="actions" /></div>
      </template>
    </div>
  </header>
</template>

<style scoped>
.bar {
  position: sticky;
  top: 0;
  z-index: 10;
  margin: 0 calc(-1 * var(--page-gutter));
  padding: var(--safe-top) var(--page-gutter) 0;
}

/* The glass sits on its own layer so that it can fade without affecting the title. */
.bar::before {
  position: absolute;
  inset: 0;
  z-index: -1;
  border-bottom: 0.5px solid var(--separator);
  background: var(--glass);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  backdrop-filter: blur(20px) saturate(180%);
  content: '';
  opacity: 0;
  transition: opacity 180ms ease;
}

.is-scrolled.bar::before {
  opacity: 1;
}

.bar__inner {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
}

.bar--large .bar__inner {
  min-height: 60px;
}

.bar__large-title {
  flex: 1;
  min-width: 0;
  font-size: var(--fs-large-title);
  font-weight: 720;
  letter-spacing: 0.01em;
  line-height: 1.2;
  transform-origin: left center;
  transition: transform 220ms var(--ease);
}

.is-scrolled .bar__large-title {
  transform: scale(0.66);
}

.bar__actions {
  display: flex;
  flex: none;
  gap: 8px;
}

.bar__side {
  display: flex;
  flex: 1 0 64px;
  align-items: center;
}

.bar__side--end {
  justify-content: flex-end;
}

.bar__title {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: var(--fs-headline);
  font-weight: 650;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bar__back {
  display: flex;
  align-items: center;
  min-height: var(--touch);
  margin-left: -8px;
  padding-right: 8px;
  color: var(--accent-text);
  font-size: var(--fs-headline);
}

.bar__back:active {
  opacity: 0.6;
}
</style>

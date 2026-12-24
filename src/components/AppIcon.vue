<script setup lang="ts">
import { ICONS, type IconName } from './icons'

withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 24 })
</script>

<template>
  <!-- Decorative: the accessible name always comes from text or an aria-label next to it. -->
  <svg :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      :d="ICONS[name]"
      fill="none"
      stroke="currentColor"
      :stroke-width="name === 'more' ? 2.6 : 1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped>
svg {
  flex: none;
}
</style>

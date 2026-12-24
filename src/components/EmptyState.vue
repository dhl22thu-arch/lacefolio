<script setup lang="ts">
/** Friendly empty screens with a drawing, an explanation and, where useful, the next step. */
defineProps<{
  title: string
  text: string
  /** Leaves out the drawing, for lists where only the search has no match. */
  compact?: boolean
}>()
</script>

<template>
  <section class="empty">
    <svg v-if="!compact" class="empty__drawing" width="148" height="148" viewBox="0 0 148 148" aria-hidden="true" focusable="false">
      <circle cx="74" cy="74" r="66" class="empty__disc" />
      <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.2" class="empty__line">
        <path d="M74 38v-5c0-3 2.4-4.300 4.300-6a6 6 0 1 0-9.600-5" />
        <path d="M74 38 52 50M74 38l22 12" />
        <path d="M61 45.500v9.500c0 5 5 8 13 8s13-3 13-8v-9.500" />
        <path d="M61 52c1 8 3 13 5 20L47 113c3.800 4.500 7.700 4.500 11.500 0 3.900 4.500 7.700 4.500 11.600 0 2.600 3 5.200 3 7.800 0 3.900 4.500 7.700 4.500 11.600 0 3.800 4.500 7.700 4.500 11.500 0L82 72c2-7 4-12 5-20" />
        <path d="M66 72c5 2 11 2 16 0" />
        <path d="M52.500 101c14 5 29 5 43 0" stroke-dasharray="1 5" />
        <path d="M74 73c-3-5-9-4-9-1s6 4 9 1Zm0 0c3-5 9-4 9-1s-6 4-9 1Z" />
      </g>
    </svg>
    <h2 class="empty__title">{{ title }}</h2>
    <p class="empty__text">{{ text }}</p>
    <div v-if="$slots.default" class="empty__actions"><slot /></div>
  </section>
</template>

<style scoped>
.empty {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  padding: 28px 12px;
  text-align: center;
}

.empty__disc {
  fill: var(--accent-soft);
  stroke: var(--stitch);
  stroke-dasharray: 3 5;
  stroke-width: 1.4;
}

.empty__line {
  stroke: var(--accent-text);
}

.empty__drawing {
  margin-bottom: 16px;
}

.empty__title {
  font-size: var(--fs-title);
  font-weight: 680;
}

.empty__text {
  max-width: 300px;
  margin-top: 6px;
  color: var(--text-2);
  font-size: var(--fs-sub);
  line-height: 1.6;
}

.empty__actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  width: 100%;
  max-width: 300px;
  margin-top: 22px;
}
</style>

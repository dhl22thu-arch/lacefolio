<script setup lang="ts">
import { RESTOCK_LABELS, RESTOCK_SHORT_LABELS } from '@/domain/labels'
import type { RestockStatus } from '@/domain/types'
import type { IconName } from './icons'
import StatusPill, { type Tone } from './StatusPill.vue'

/** Whether the dress will be sold again. The icon and the text tell the states apart, not the colour. */
defineProps<{ status: RestockStatus; short?: boolean }>()

const DISPLAY: Record<RestockStatus, { tone: Tone; icon: IconName }> = {
  PLANNED: { tone: 'success', icon: 'repeat' },
  NOT_PLANNED: { tone: 'neutral', icon: 'minus' },
  UNKNOWN: { tone: 'neutral', icon: 'question' },
}
</script>

<template>
  <StatusPill :tone="DISPLAY[status].tone" :icon="DISPLAY[status].icon">{{
    short ? RESTOCK_SHORT_LABELS[status] : RESTOCK_LABELS[status]
  }}</StatusPill>
</template>

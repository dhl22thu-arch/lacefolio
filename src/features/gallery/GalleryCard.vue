<script setup lang="ts">
import { computed } from 'vue'
import PhotoImage from '@/components/PhotoImage.vue'
import RestockPill from '@/components/RestockPill.vue'
import StatusPill from '@/components/StatusPill.vue'
import { SALE_TYPE_LABELS } from '@/domain/labels'
import { isOpen, type ItemView } from '@/domain/selectors'

const props = defineProps<{ view: ItemView }>()

const item = computed(() => props.view.item)
const badge = computed(() => {
  if (item.value.lifecycle === 'WISHLIST') {
    const { saleType } = item.value.release
    return saleType ? { text: SALE_TYPE_LABELS[saleType], tone: 'neutral' as const, icon: 'heart' as const } : null
  }
  return isOpen(props.view) ? { text: '还有待付', tone: 'warning' as const, icon: 'coin' as const } : null
})
</script>

<template>
  <article class="tile">
    <PhotoImage class="tile__photo" :photo-id="item.photoIds[0] ?? null" />
    <p v-if="badge" class="tile__badge">
      <StatusPill :tone="badge.tone" :icon="badge.icon">{{ badge.text }}</StatusPill>
    </p>
    <div class="tile__text">
      <h2 class="tile__name">
        <RouterLink :to="`/items/${item.id}`" class="tile__link">{{ item.name }}</RouterLink>
      </h2>
      <p v-if="item.brand" class="tile__brand">{{ item.brand }}</p>
      <!-- Only good news is worth a badge; it stays off the photo. -->
      <p v-if="item.lifecycle === 'WISHLIST' && item.restockStatus === 'PLANNED'" class="tile__restock">
        <RestockPill status="PLANNED" short />
      </p>
      <p class="tile__note"><slot /></p>
    </div>
  </article>
</template>

<style scoped>
.tile {
  position: relative;
  min-width: 0;
}

.tile__photo {
  width: 100%;
  aspect-ratio: 3 / 4;
  border-radius: 20px;
}

.tile__badge {
  position: absolute;
  top: 8px;
  left: 8px;
}

.tile__text {
  padding: 8px 4px 0;
}

.tile__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: var(--fs-sub);
  font-weight: 600;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.tile__link::after {
  position: absolute;
  inset: 0;
  border-radius: 20px;
  content: '';
}

.tile__link:focus-visible {
  outline: none;
}

.tile__link:focus-visible::after {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.tile__brand,
.tile__note {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.tile__brand {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tile__restock {
  margin: 4px 0 2px;
}

.tile__note:empty {
  display: none;
}
</style>

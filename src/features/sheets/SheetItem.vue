<script setup lang="ts">
import PhotoImage from '@/components/PhotoImage.vue'
import { variantText } from '@/domain/labels'
import type { ItemView } from '@/domain/selectors'

/** Says which dress a sheet is about. */
defineProps<{ view: ItemView }>()
</script>

<template>
  <div class="about">
    <PhotoImage class="about__photo" :photo-id="view.item.photoIds[0] ?? null" />
    <p class="about__text">
      <span class="about__name">{{ view.item.name }}</span>
      <span class="about__variant">{{ [view.item.brand, variantText(view.item)].filter(Boolean).join(' · ') }}</span>
    </p>
  </div>
</template>

<style scoped>
.about {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
}

.about__photo {
  flex: none;
  width: 40px;
  height: 50px;
  border-radius: 9px;
}

.about__photo :deep(.photo__note) {
  display: none;
}

.about__text {
  min-width: 0;
}

.about__name {
  display: -webkit-box;
  overflow: hidden;
  font-weight: 600;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.about__variant {
  display: block;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-foot);
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

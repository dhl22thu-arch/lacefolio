<script setup lang="ts">
import { usePhotoUrl, type PhotoVariant } from '@/media/photoLoader'
import AppIcon from './AppIcon.vue'

/** A stored photo, or a drawn placeholder when there is none or its file is missing. */
const props = withDefaults(
  defineProps<{
    photoId: string | null
    variant?: PhotoVariant
    alt?: string
    /** Unsaved photos are not in the database yet and are passed directly. */
    source?: Blob | null
    fit?: 'cover' | 'contain'
  }>(),
  { variant: 'thumbnail', alt: '', source: null, fit: 'cover' },
)

const { url, state, retry } = usePhotoUrl(
  () => props.photoId,
  props.variant,
  () => props.source,
)
</script>

<template>
  <span class="photo" :class="`photo--${fit}`">
    <img v-if="url !== null && state === 'ready'" :src="url" :alt="alt" draggable="false" decoding="async" @error="retry" />
    <span v-else-if="state === 'missing'" class="photo__placeholder">
      <AppIcon name="dress" :size="34" />
      <span v-if="photoId !== null" class="photo__note">照片缺失</span>
    </span>
  </span>
</template>

<style scoped>
.photo {
  position: relative;
  display: block;
  overflow: hidden;
  background: var(--sunken);
}

.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo--contain img {
  object-fit: contain;
}

.photo__placeholder {
  position: absolute;
  inset: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-content: center;
  justify-items: center;
  gap: 4px;
  background: linear-gradient(160deg, var(--accent-soft), var(--sunken));
  color: var(--accent-text);
}

.photo__placeholder > svg {
  max-width: 100%;
  opacity: 0.72;
}

.photo__note {
  font-size: var(--fs-caption);
  line-height: 1.2;
}
</style>

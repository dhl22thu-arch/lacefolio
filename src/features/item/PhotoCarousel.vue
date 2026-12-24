<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import PhotoImage from '@/components/PhotoImage.vue'
import { useModalDialog } from '@/composables/modalDialog'
import { useLedgerStore } from '@/stores/ledger'

/** Swipeable photos of one dress and a full-screen viewer showing them uncropped. */
const props = defineProps<{ photoIds: string[]; name: string }>()
const ledger = useLedgerStore()

const index = ref(0)
watch(
  () => props.photoIds.length,
  (count) => (index.value = Math.min(index.value, Math.max(count - 1, 0))),
)

/** The frame follows the cover, within limits that keep the amounts below in reach. */
const ratio = computed(() => {
  const cover = ledger.photos.find((photo) => photo.id === props.photoIds[0])
  return cover ? Math.min(Math.max(cover.width / cover.height, 0.8), 1.4) : 1.25
})

function trackPosition(event: Event): void {
  const strip = event.target as HTMLElement
  index.value = Math.round(strip.scrollLeft / Math.max(strip.clientWidth, 1))
}

/** Full-size pictures are only decoded around the visible one to keep memory low. */
const isNear = (position: number) => Math.abs(position - index.value) <= 1

const viewerOpen = ref(false)
const viewer = useTemplateRef<HTMLDialogElement>('viewer')
const viewerStrip = useTemplateRef<HTMLElement>('viewerStrip')
const { rendered, visible } = useModalDialog(
  viewer,
  () => viewerOpen.value,
  () => (viewerOpen.value = false),
)
watch(
  rendered,
  () => {
    const strip = viewerStrip.value
    if (strip) strip.scrollLeft = strip.clientWidth * index.value
  },
  { flush: 'post' },
)
</script>

<template>
  <div class="carousel">
    <div v-if="photoIds.length > 0" class="carousel__strip" @scroll.passive="trackPosition">
      <button
        v-for="(id, position) in photoIds"
        :key="id"
        type="button"
        class="carousel__slide"
        :style="{ aspectRatio: String(ratio) }"
        :aria-label="`查看第 ${position + 1} 张照片，共 ${photoIds.length} 张`"
        @click="viewerOpen = true"
      >
        <PhotoImage v-if="isNear(position)" class="carousel__image" :photo-id="id" variant="full" :alt="name" />
      </button>
    </div>
    <PhotoImage v-else class="carousel__empty" :photo-id="null" />
    <p v-if="photoIds.length > 1" class="carousel__count" aria-hidden="true">{{ index + 1 }} / {{ photoIds.length }}</p>

    <dialog ref="viewer" class="viewer" :class="{ 'is-visible': visible }" aria-label="查看照片" @cancel.prevent="viewerOpen = false">
      <template v-if="rendered">
        <div ref="viewerStrip" class="viewer__strip" @scroll.passive="trackPosition">
          <div v-for="(id, position) in photoIds" :key="id" class="viewer__slide">
            <PhotoImage v-if="isNear(position)" class="viewer__image" :photo-id="id" variant="full" :alt="name" fit="contain" />
          </div>
        </div>
        <button type="button" class="viewer__close" aria-label="关闭" @click="viewerOpen = false">
          <AppIcon name="close" />
        </button>
        <p v-if="photoIds.length > 1" class="viewer__count">{{ index + 1 }} / {{ photoIds.length }}</p>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
.carousel {
  position: relative;
}

.carousel__strip {
  display: flex;
  overflow-x: auto;
  border-radius: 26px;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.carousel__strip::-webkit-scrollbar,
.viewer__strip::-webkit-scrollbar {
  display: none;
}

.carousel__slide {
  flex: none;
  width: 100%;
  background: var(--sunken);
  scroll-snap-align: center;
}

.carousel__slide:focus-visible {
  outline-offset: -3px;
}

.carousel__image {
  width: 100%;
  height: 100%;
}

.carousel__empty {
  aspect-ratio: 16 / 9;
  border-radius: 26px;
}

.carousel__count,
.viewer__count {
  position: absolute;
  bottom: 12px;
  left: 50%;
  padding: 2px 12px;
  border-radius: 12px;
  background: rgba(24, 14, 18, 0.62);
  color: #ffffff;
  font-size: var(--fs-foot);
  font-variant-numeric: tabular-nums;
  transform: translateX(-50%);
  pointer-events: none;
}

.viewer {
  position: fixed;
  inset: 0;
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  background: #120c0e;
  opacity: 0;
  transition: opacity 240ms ease;
}

.viewer.is-visible {
  opacity: 1;
}

.viewer::backdrop {
  background: none;
}

.viewer__strip {
  display: flex;
  height: 100%;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.viewer__slide {
  flex: none;
  width: 100%;
  height: 100%;
  scroll-snap-align: center;
}

.viewer__image {
  width: 100%;
  height: 100%;
  background: none;
}

.viewer__close {
  position: absolute;
  top: calc(var(--safe-top) + 10px);
  right: 14px;
  display: grid;
  place-items: center;
  width: var(--touch);
  height: var(--touch);
  border-radius: 50%;
  background: rgba(24, 14, 18, 0.62);
  color: #ffffff;
}

.viewer__close:focus-visible {
  outline-color: #ffffff;
}

.viewer__count {
  bottom: calc(var(--safe-bottom) + 16px);
}
</style>

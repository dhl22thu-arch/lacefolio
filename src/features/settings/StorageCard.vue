<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import type { PhotoMeta } from '@/domain/types'
import { offlineReady } from '@/pwa/serviceWorker'
import { formatBytes } from '@/shared/bytes'
import { db } from '@/storage/db'
import { describeError } from '@/storage/errors'
import { deleteUnreferencedPhotos, listUnreferencedPhotos } from '@/storage/ledgerRepository'
import {
  persistenceState,
  requestPersistence,
  storageUsage,
  type PersistenceState,
  type StorageUsage,
} from '@/storage/persistence'
import { useUiStore } from '@/stores/ui'

/** What the browser says about keeping the data on this device. */
const ui = useUiStore()

const persistence = ref<PersistenceState>('BEST_EFFORT')
const usage = shallowRef<StorageUsage | null>(null)
const unused = shallowRef<PhotoMeta[]>([])

const PERSISTENCE_TEXT: Record<PersistenceState, { value: string; hint: string }> = {
  PERSISTED: { value: '已开启', hint: '浏览器同意长期保留。清除网站数据或删除应用时，账本仍会消失。' },
  BEST_EFFORT: { value: '尽力保留', hint: '空间不足或长期不用时，系统可能清理数据。请定期备份。' },
  UNSUPPORTED: { value: '无法确认', hint: '这个浏览器没有提供长期保留的功能。请定期备份。' },
}
const unusedBytes = computed(() => unused.value.reduce((total, photo) => total + photo.byteSize, 0))

async function refresh(): Promise<void> {
  persistence.value = await persistenceState()
  usage.value = await storageUsage()
  unused.value = await listUnreferencedPhotos(db).catch(() => [])
}
onMounted(refresh)

async function request(): Promise<void> {
  persistence.value = await requestPersistence()
  ui.toast(
    persistence.value === 'PERSISTED' ? '浏览器已同意长期保留' : '浏览器暂时没有同意，请继续定期备份。',
    persistence.value === 'PERSISTED' ? 'success' : 'plain',
  )
}

async function removeUnused(): Promise<void> {
  const choice = await ui.ask({
    title: `删除 ${unused.value.length} 张未使用的照片？`,
    message: '这些照片没有被任何记录使用，通常是恢复旧备份后留下的。删除后不能找回。',
    actions: [
      { value: 'back', label: '保留', role: 'cancel' },
      { value: 'delete', label: '删除', role: 'destructive' },
    ],
  })
  if (choice !== 'delete') return
  try {
    await deleteUnreferencedPhotos(
      db,
      unused.value.map((photo) => photo.id),
    )
    ui.toast('已删除未使用的照片', 'success')
  } catch (error) {
    ui.toast(describeError(error), 'danger')
  }
  await refresh()
}
</script>

<template>
  <div class="list">
    <div class="row">
      <AppIcon name="box" :size="22" class="row__icon" />
      <span class="row__main">
        <span class="row__title">长期保留</span>
        <span class="row__hint">{{ PERSISTENCE_TEXT[persistence].hint }}</span>
      </span>
      <span class="row__value">{{ PERSISTENCE_TEXT[persistence].value }}</span>
    </div>
    <button v-if="persistence === 'BEST_EFFORT'" type="button" class="row" @click="request">
      <AppIcon name="checkCircle" :size="22" class="row__icon" /><span class="row__main">请求长期保留</span>
    </button>
    <div class="row">
      <AppIcon name="phone" :size="22" class="row__icon" />
      <span class="row__main">
        <span class="row__title">离线使用</span>
        <span class="row__hint">{{
          offlineReady ? '应用已存到这台设备，没有网络也能打开。' : '第一次联网打开后，需要一点时间存到设备上。'
        }}</span>
      </span>
      <span class="row__value">{{ offlineReady ? '已就绪' : '未就绪' }}</span>
    </div>
    <div v-if="usage" class="row">
      <AppIcon name="photo" :size="22" class="row__icon" />
      <span class="row__main">已用空间</span>
      <span class="row__value">约 {{ formatBytes(usage.usage) }}</span>
    </div>
    <button v-if="unused.length > 0" type="button" class="row" @click="removeUnused">
      <AppIcon name="trash" :size="22" class="row__icon" />
      <span class="row__main">
        <span class="row__title">清理未使用的照片</span>
        <span class="row__hint">{{ unused.length }} 张，约 {{ formatBytes(unusedBytes) }}</span>
      </span>
      <AppIcon name="chevronRight" :size="18" class="row__chevron" />
    </button>
  </div>
</template>

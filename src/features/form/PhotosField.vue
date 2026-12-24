<script setup lang="ts">
import AppIcon from '@/components/AppIcon.vue'
import PhotoImage from '@/components/PhotoImage.vue'
import { LIMITS } from '@/domain/item'
import { useUiStore } from '@/stores/ui'

/** Strip of photos. The first one is the cover used in lists. */
const photoIds = defineModel<string[]>({ required: true })
defineProps<{ previews: Map<string, Blob>; processing: number; error: string | null }>()
const emit = defineEmits<{ add: [files: File[]] }>()
const ui = useUiStore()

function pick(event: Event): void {
  const input = event.target as HTMLInputElement
  const files = [...(input.files ?? [])]
  // Without this, choosing the same picture again would not fire another event.
  input.value = ''
  if (files.length > 0) emit('add', files)
}

async function manage(id: string, index: number): Promise<void> {
  const choice = await ui.ask({
    title: `第 ${index + 1} 张照片`,
    message: index === 0 ? '这张是封面，会显示在列表里。' : undefined,
    actions: [
      ...(index > 0 ? [{ value: 'cover' as const, label: '设为封面', role: 'primary' as const }] : []),
      { value: 'remove' as const, label: '移除照片', role: 'destructive' as const },
      { value: 'cancel' as const, label: '取消', role: 'cancel' as const },
    ],
  })
  if (choice === 'cover') photoIds.value = [id, ...photoIds.value.filter((entry) => entry !== id)]
  if (choice === 'remove') photoIds.value = photoIds.value.filter((entry) => entry !== id)
}
</script>

<template>
  <div class="photos">
    <ul class="photos__strip">
      <li v-for="(id, index) in photoIds" :key="id">
        <button type="button" class="photos__item" :aria-label="`管理第 ${index + 1} 张照片`" @click="manage(id, index)">
          <PhotoImage class="photos__image" :photo-id="id" :source="previews.get(id) ?? null" />
          <span v-if="index === 0" class="photos__cover">封面</span>
        </button>
      </li>
      <li v-for="number in processing" :key="`processing-${number}`" class="photos__item photos__item--busy" role="status">
        正在处理
      </li>
      <li v-if="photoIds.length + processing < LIMITS.photos">
        <label class="photos__item photos__add">
          <input type="file" accept="image/*" multiple class="sr-only" @change="pick" />
          <AppIcon name="photo" :size="26" />
          <span>添加照片</span>
        </label>
      </li>
    </ul>
    <p v-if="error" class="photos__note field-error" role="alert"><AppIcon name="alert" :size="16" />{{ error }}</p>
    <p class="photos__note">照片会缩小到长边 2048 像素以内的 JPEG 保存，备份的也是这个版本。原图请在相册里另外保留。</p>
  </div>
</template>

<style scoped>
.photos {
  padding: 14px 0;
}

.photos__strip {
  display: flex;
  gap: 10px;
  padding: 0 16px;
  overflow-x: auto;
  scrollbar-width: none;
}

.photos__strip::-webkit-scrollbar {
  display: none;
}

.photos__item {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-content: center;
  justify-items: center;
  flex: none;
  gap: 4px;
  width: 90px;
  height: 120px;
  overflow: hidden;
  border-radius: var(--radius-photo);
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.photos__image {
  position: absolute;
  inset: 0;
}

.photos__item--busy {
  background: var(--sunken);
}

.photos__add {
  border: 1.5px dashed var(--stitch);
  color: var(--accent-text);
  cursor: pointer;
}

.photos__add:has(:focus-visible) {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.photos__cover {
  position: absolute;
  bottom: 6px;
  left: 6px;
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font-size: var(--fs-caption);
}

.photos__note {
  margin: 10px 16px 0;
  color: var(--text-2);
  font-size: var(--fs-foot);
  line-height: 1.45;
}

.photos__note.field-error {
  color: var(--danger);
}
</style>

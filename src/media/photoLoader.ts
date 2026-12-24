import { onScopeDispose, ref, watch } from 'vue'
import { db } from '@/storage/db'
import { createThumbnail } from './imageProcessing'

export type PhotoVariant = 'thumbnail' | 'full'
export type PhotoState = 'loading' | 'ready' | 'missing'

/** Restored backups contain no thumbnails. They are rebuilt one at a time to keep memory low. */
let rebuildQueue: Promise<unknown> = Promise.resolve()

function rebuildThumbnail(id: string, image: Blob): Promise<Blob> {
  const task = rebuildQueue.then(async () => {
    try {
      const bytes = await createThumbnail(image)
      await db.thumbnails.put({ id, type: 'image/jpeg', bytes })
      return new Blob([bytes], { type: 'image/jpeg' })
    } catch {
      return image
    }
  })
  rebuildQueue = task
  return task
}

export async function loadPhoto(id: string, variant: PhotoVariant): Promise<Blob | null> {
  if (variant === 'thumbnail') {
    const thumbnail = await db.thumbnails.get(id)
    if (thumbnail) return new Blob([thumbnail.bytes], { type: thumbnail.type })
  }
  const file = await db.photoFiles.get(id)
  if (!file) return null
  const image = new Blob([file.bytes], { type: file.type })
  return variant === 'thumbnail' ? rebuildThumbnail(id, image) : image
}

/**
 * Object URL for a stored photo. The URL is released with the component, and `retry` creates a
 * new one because iOS may invalidate object URLs while the app is in the background.
 */
export function usePhotoUrl(id: () => string | null, variant: PhotoVariant, override: () => Blob | null = () => null) {
  const url = ref<string | null>(null)
  const state = ref<PhotoState>('loading')
  let request = 0
  let retries = 0

  function release(): void {
    if (url.value !== null) URL.revokeObjectURL(url.value)
    url.value = null
  }

  async function load(): Promise<void> {
    request += 1
    const current = request
    const photoId = id()
    let blob = override()
    if (blob === null && photoId !== null) {
      blob = await loadPhoto(photoId, variant).catch(() => null)
    }
    if (current !== request) return
    release()
    if (blob === null) {
      state.value = 'missing'
      return
    }
    url.value = URL.createObjectURL(blob)
    state.value = 'ready'
  }

  function retry(): void {
    retries += 1
    if (retries <= 2) void load()
    else state.value = 'missing'
  }

  watch(
    [id, override],
    () => {
      retries = 0
      state.value = 'loading'
      void load()
    },
    { immediate: true },
  )
  onScopeDispose(() => {
    request += 1
    release()
  })
  return { url, state, retry }
}

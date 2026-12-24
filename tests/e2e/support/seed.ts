import type { Page } from '@playwright/test'
import type { Item, PhotoMeta } from '@/domain/types'

export interface SeedPhoto {
  id: string
  width: number
  height: number
  /** Dress and background colours of the drawn picture. */
  colors: [string, string, string]
}

/**
 * Writes records straight into IndexedDB, for tests that are not about data entry. The app must
 * have been opened once, so that it created its own database. Pictures are drawn on a canvas.
 */
export async function seedLedger(page: Page, items: Item[], photos: SeedPhoto[] = []): Promise<void> {
  await page.evaluate(
    async ({ items, photos }) => {
      const drawn: { bytes: ArrayBuffer; thumbnail: ArrayBuffer; meta: PhotoMeta }[] = []
      for (const photo of photos) {
        const draw = (width: number, height: number): ArrayBuffer => {
          const canvas = document.createElement('canvas')
          canvas.width = width
          canvas.height = height
          const context = canvas.getContext('2d') as CanvasRenderingContext2D
          const [dress, light, dark] = photo.colors
          const background = context.createLinearGradient(0, 0, width, height)
          background.addColorStop(0, light)
          background.addColorStop(1, dark)
          context.fillStyle = background
          context.fillRect(0, 0, width, height)
          const scale = Math.min(width, height) / 512
          context.translate(width / 2 - 256 * scale, height / 2 - 258 * scale)
          context.scale(scale, scale)
          context.fillStyle = dress
          context.shadowColor = 'rgba(0, 0, 0, 0.25)'
          context.shadowBlur = 24
          context.fill(
            new Path2D(
              'M200 60h20l6 60c18 16 42 16 60 0l6-60h20l6 70c0 34-10 60-17 86 42 66 82 120 112 184-105 38-205 38-310 0 30-64 70-118 112-184-7-26-17-52-17-86z',
            ),
          )
          // Not `toBlob`: Chrome postpones it until the page is idle, up to a second per picture.
          const base64 = canvas.toDataURL('image/jpeg', 0.86).split(',')[1] as string
          return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)).buffer
        }
        const bytes = draw(photo.width, photo.height)
        const shrink = Math.min(1, 640 / Math.max(photo.width, photo.height))
        const thumbnail = draw(Math.round(photo.width * shrink), Math.round(photo.height * shrink))
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        drawn.push({
          bytes,
          thumbnail,
          meta: {
            id: photo.id,
            type: 'image/jpeg',
            width: photo.width,
            height: photo.height,
            byteSize: bytes.byteLength,
            sha256: [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join(''),
            createdAt: new Date().toISOString(),
            revision: 1,
          },
        })
      }

      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('lacefolio')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      await new Promise<void>((resolve, reject) => {
        const transaction = database.transaction(['items', 'photos', 'photoFiles', 'thumbnails', 'meta'], 'readwrite')
        items.forEach((item, index) => {
          transaction.objectStore('items').put({ ...item, revision: index + 1, createdRevision: index + 1 })
        })
        for (const { meta, bytes, thumbnail } of drawn) {
          transaction.objectStore('photos').put(meta)
          transaction.objectStore('photoFiles').put({ id: meta.id, type: meta.type, bytes })
          transaction.objectStore('thumbnails').put({ id: meta.id, type: meta.type, bytes: thumbnail })
        }
        transaction.objectStore('meta').put({ key: 'ledger', value: { revision: items.length } })
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
      })
      database.close()
    },
    { items, photos },
  )
  // Written behind the app's back, so its live queries have to start over.
  await page.reload()
}

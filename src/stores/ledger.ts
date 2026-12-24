import { liveQuery, type Subscription } from 'dexie'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { deviceTimeZone, localDateInZone } from '@/domain/dates'
import {
  buildView,
  computeMetrics,
  isPlanRecord,
  missingInfo,
  wardrobeSummary,
  type ItemView,
} from '@/domain/selectors'
import type { Item, PhotoMeta } from '@/domain/types'
import { db, type Tombstone } from '@/storage/db'
import { describeError } from '@/storage/errors'
import { createItem, deleteItem, updateItem, type ItemChange, type NewPhoto } from '@/storage/ledgerRepository'
import { requestPersistence } from '@/storage/persistence'

/**
 * Live, read-only picture of the ledger plus the actions that change it. IndexedDB is the source
 * of truth: live queries also deliver changes made in other tabs.
 */
export const useLedgerStore = defineStore('ledger', () => {
  const items = shallowRef<Item[]>([])
  const photos = shallowRef<PhotoMeta[]>([])
  const tombstones = shallowRef<Tombstone[]>([])
  const ready = ref(false)
  const failure = ref<string | null>(null)

  /** Moves only when a calendar day changes somewhere relevant, so lists do not redraw every minute. */
  const now = shallowRef(new Date())
  /** Today on this device, used as the default and upper limit for payment dates. */
  const today = computed(() => localDateInZone(now.value, deviceTimeZone()))

  const views = computed(() => items.value.map((item) => buildView(item, now.value)))
  const viewsById = computed(() => new Map(views.value.map((view) => [view.item.id, view])))
  const planViews = computed(() => views.value.filter(isPlanRecord))
  const wishViews = computed(() => views.value.filter((view) => view.item.lifecycle === 'WISHLIST'))
  const ownedViews = computed(() => views.value.filter((view) => view.item.lifecycle === 'OWNED'))
  const metrics = computed(() => computeMetrics(views.value))
  const missing = computed(() => missingInfo(views.value))
  const wardrobe = computed(() => wardrobeSummary(views.value))

  function findView(id: string): ItemView | undefined {
    return viewsById.value.get(id)
  }

  let subscription: Subscription | null = null

  function subscribe(): void {
    subscription?.unsubscribe()
    subscription = liveQuery(() =>
      Promise.all([db.items.toArray(), db.photos.toArray(), db.tombstones.toArray()]),
    ).subscribe({
      next: ([nextItems, nextPhotos, nextTombstones]) => {
        items.value = nextItems
        photos.value = nextPhotos
        tombstones.value = nextTombstones
        failure.value = null
        ready.value = true
        refreshClock()
      },
      error: (error: unknown) => {
        failure.value = describeError(error)
      },
    })
  }

  /** iOS can drop the database connection of a suspended app; reopening it is enough to recover. */
  async function reconnect(): Promise<void> {
    try {
      await db.meta.get('ledger')
      if (failure.value === null) return
    } catch {
      db.close()
    }
    try {
      await db.open()
      subscribe()
    } catch (error) {
      failure.value = describeError(error)
    }
  }

  function dateKey(instant: Date): string {
    const zones = new Set([deviceTimeZone(), ...items.value.map((item) => item.timeZone)])
    return [...zones].map((zone) => localDateInZone(instant, zone)).join()
  }

  function refreshClock(): void {
    const instant = new Date()
    if (dateKey(instant) !== dateKey(now.value)) now.value = instant
  }

  function start(): void {
    subscribe()
    setInterval(refreshClock, 20_000)
    const onForeground = () => {
      if (document.visibilityState !== 'visible') return
      refreshClock()
      void reconnect()
    }
    document.addEventListener('visibilitychange', onForeground)
    window.addEventListener('pageshow', onForeground)
  }

  /** Shows a saved record at once instead of waiting for the live query. */
  function remember(saved: Item): Item {
    items.value = [...items.value.filter((item) => item.id !== saved.id), saved]
    return saved
  }

  async function create(item: Item, newPhotos: NewPhoto[] = []): Promise<Item> {
    const saved = remember(await createItem(db, item, { photos: newPhotos, now: new Date().toISOString() }))
    // Asked after real data exists, when browsers are most likely to agree.
    void requestPersistence()
    return saved
  }

  async function update(change: Omit<ItemChange, 'now'>): Promise<Item> {
    return remember(await updateItem(db, { ...change, now: new Date().toISOString() }))
  }

  async function remove(item: Pick<Item, 'id' | 'revision'>): Promise<void> {
    await deleteItem(db, { id: item.id, expectedRevision: item.revision })
    items.value = items.value.filter((entry) => entry.id !== item.id)
  }

  return {
    items,
    photos,
    tombstones,
    ready,
    failure,
    now,
    today,
    views,
    planViews,
    wishViews,
    ownedViews,
    metrics,
    missing,
    wardrobe,
    findView,
    start,
    reconnect,
    create,
    update,
    remove,
  }
})

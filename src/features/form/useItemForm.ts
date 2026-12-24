import { computed, onScopeDispose, ref, shallowRef, toRaw, watch } from 'vue'
import { deviceTimeZone } from '@/domain/dates'
import { DOMAIN_MESSAGES } from '@/domain/errors'
import {
  applyValues,
  formFromItem,
  mergeForms,
  parseItemForm,
  previewFinance,
  type FormErrors,
  type FormKind,
  type ItemForm,
} from '@/domain/form'
import { assertEditAllowed, createEmptyItem, financeImpact, LIMITS, type ImpactRow } from '@/domain/item'
import { recordPayment } from '@/domain/ledger'
import { formatMoney } from '@/domain/money'
import { DEPOSIT_TARGET, type Item, type Timestamp } from '@/domain/types'
import { processImage } from '@/media/imageProcessing'
import { createId } from '@/shared/id'
import { db } from '@/storage/db'
import { deleteDraft, loadDraft, saveDraft, saveDraftPhoto } from '@/storage/drafts'
import { ConflictError, describeError } from '@/storage/errors'
import type { NewPhoto } from '@/storage/ledgerRepository'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

export type FormMode = 'NEW' | 'EDIT' | 'CONVERT'

export interface FormOptions {
  mode: FormMode
  /** The record to edit or convert. */
  itemId: string | null
  newKind: FormKind
  /** Creates another purchase of the same design from this record. */
  copyOf: string | null
}

const AUTOSAVE_DELAY = 500

function kindOf(item: Item): FormKind {
  if (item.lifecycle === 'WISHLIST') return 'WISH'
  return item.lifecycle === 'OWNED' ? 'WARDROBE' : 'PLAN'
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/**
 * State and behaviour of the record form. Typing survives everything short of an explicit
 * "discard": reloads through drafts, conflicts through a three-way merge, and failed saves by
 * simply staying in the form.
 */
export function useItemForm(options: FormOptions) {
  const ledger = useLedgerStore()
  const settings = useSettingsStore()
  const ui = useUiStore()

  const existing = options.itemId === null ? null : (ledger.findView(options.itemId)?.item ?? null)
  const source = options.copyOf === null ? null : (ledger.findView(options.copyOf)?.item ?? null)
  const found = options.mode === 'NEW' || existing !== null

  const draftKey =
    options.mode === 'NEW'
      ? `new:${options.newKind}${source ? `:${source.id}` : ''}`
      : `${options.mode === 'EDIT' ? 'edit' : 'plan'}:${options.itemId}`

  /** The stored record the input is based on; replaced by the current one after a conflict. */
  const base = shallowRef<Item>(
    existing ??
      createEmptyItem({
        id: createId(),
        currency: settings.preferences.defaultCurrency,
        timeZone: deviceTimeZone(),
        now: new Date().toISOString(),
      }),
  )
  const kind = ref<FormKind>(options.mode === 'EDIT' && existing ? kindOf(existing) : options.newKind)
  const creating = ref(options.mode === 'NEW')

  function startingForm(): ItemForm {
    if (!source) return formFromItem(base.value, ledger.today)
    // Same design, separate purchase: everything except the money that already moved.
    const copied = formFromItem(source, ledger.today)
    return {
      ...copied,
      fees: copied.fees.map((fee) => ({ ...fee, id: createId() })),
      receivedDate: '',
      trackPayments: false,
    }
  }

  const initial = shallowRef<ItemForm>(startingForm())
  const form = ref<ItemForm>(clone(initial.value))
  const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(initial.value))

  const errors = ref<FormErrors>({})
  const failure = ref<string | null>(null)
  const saving = ref(false)
  /** Fields that were changed both here and elsewhere; empty after a clean merge, `null` before any. */
  const conflicts = ref<(keyof ItemForm)[] | null>(null)
  const deletedElsewhere = ref(false)
  const operationId = createId()
  let finished = false

  // ---------------------------------------------------------------- photos

  const staged = shallowRef(new Map<string, NewPhoto>())
  /** One stable Blob per new photo, so previews do not reload on every keystroke. */
  const stagedPreviews = shallowRef(new Map<string, Blob>())
  const processing = ref(0)
  const photoError = ref<string | null>(null)

  function stage(photo: NewPhoto): void {
    staged.value = new Map(staged.value).set(photo.meta.id, photo)
    const preview = new Blob([photo.thumbnail], { type: 'image/jpeg' })
    stagedPreviews.value = new Map(stagedPreviews.value).set(photo.meta.id, preview)
  }

  async function addPhotos(files: File[]): Promise<void> {
    const room = LIMITS.photos - form.value.photoIds.length - processing.value
    const accepted = files.slice(0, Math.max(room, 0))
    photoError.value = accepted.length < files.length ? DOMAIN_MESSAGES.TOO_MANY_PHOTOS : null
    processing.value += accepted.length
    // One at a time: a phone cannot hold several decoded camera pictures in memory.
    for (const file of accepted) {
      try {
        const photo = await processImage(file)
        stage(photo)
        form.value.photoIds.push(photo.meta.id)
        await saveDraftPhoto(db, { id: photo.meta.id, draftKey, ...photo }).catch(() => (draftFailed.value = true))
      } catch (error) {
        photoError.value = describeError(error)
      } finally {
        processing.value -= 1
      }
    }
  }

  // ---------------------------------------------------------------- drafts

  const restoredDraft = ref<Timestamp | null>(null)
  const draftFailed = ref(false)
  let draftChecked = false
  let timer: ReturnType<typeof setTimeout> | undefined

  async function restoreDraft(): Promise<void> {
    const stored = await loadDraft(db, draftKey).catch(() => null)
    if (stored && !finished) {
      const { draft, photos } = stored
      if (creating.value && ledger.findView(draft.itemId)) {
        // The record was saved, but the app was closed before its draft could be removed.
        await deleteDraft(db, draftKey).catch(() => {})
      } else {
        for (const photo of photos) stage({ meta: photo.meta, bytes: photo.bytes, thumbnail: photo.thumbnail })
        const mine: ItemForm = { ...initial.value, ...draft.form }
        if (creating.value) {
          base.value = { ...base.value, id: draft.itemId }
          form.value = mine
        } else if (draft.baseRevision === base.value.revision) {
          form.value = mine
        } else {
          const merged = mergeForms({ ...initial.value, ...draft.base }, mine, initial.value)
          form.value = merged.form
          conflicts.value = merged.conflicts
        }
        if (dirty.value) restoredDraft.value = draft.savedAt
      }
    }
    draftChecked = true
  }

  async function persistDraft(): Promise<void> {
    clearTimeout(timer)
    if (!draftChecked || finished || !found) return
    try {
      if (dirty.value) {
        await saveDraft(db, {
          key: draftKey,
          form: toRaw(form.value),
          base: initial.value,
          baseRevision: creating.value ? null : base.value.revision,
          itemId: base.value.id,
          savedAt: new Date().toISOString(),
        })
      } else {
        await deleteDraft(db, draftKey)
      }
      draftFailed.value = false
    } catch {
      draftFailed.value = true
    }
  }

  async function discardDraft(): Promise<void> {
    form.value = clone(initial.value)
    restoredDraft.value = null
    conflicts.value = null
    errors.value = {}
    staged.value = new Map()
    stagedPreviews.value = new Map()
    await deleteDraft(db, draftKey).catch(() => {})
  }

  void restoreDraft()
  watch(
    form,
    () => {
      clearTimeout(timer)
      timer = setTimeout(() => void persistDraft(), AUTOSAVE_DELAY)
    },
    { deep: true },
  )
  watch(dirty, (value) => ui.setUnsaved(draftKey, value && !finished))

  // iOS may discard the app as soon as it is in the background.
  const onHidden = () => {
    if (document.visibilityState === 'hidden') void persistDraft()
  }
  document.addEventListener('visibilitychange', onHidden)
  window.addEventListener('pagehide', persistDraft)
  onScopeDispose(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onHidden)
    window.removeEventListener('pagehide', persistDraft)
    ui.setUnsaved(draftKey, false)
  })

  // ---------------------------------------------------------- live amounts

  const finance = computed(() => previewFinance(base.value, form.value, kind.value))
  /** What saving would change about existing amounts. */
  const impact = computed<ImpactRow[]>(() => {
    if (creating.value || !base.value.hasPaymentPlan) return []
    const parsed = parseItemForm(form.value, kind.value, ledger.today)
    if (!parsed.ok) return []
    return financeImpact(base.value, applyValues(base.value, parsed.values, form.value, kind.value))
  })

  // ---------------------------------------------------------------- saving

  async function confirmAmounts(next: Item, overpaid: number): Promise<boolean> {
    if (overpaid > 0) {
      const choice = await ui.ask({
        title: `确认多付 ${formatMoney(overpaid, next.currency)}？`,
        message: '实付定金高于约定的定金。多付部分会单独显示，不会自动抵扣尾款。',
        actions: [
          { value: 'back', label: '返回修改', role: 'cancel' },
          { value: 'save', label: '确认保存', role: 'primary' },
        ],
      })
      if (choice !== 'save') return false
    }
    if (base.value.ledger.length > 0 && impact.value.length > 0) {
      const choice = await ui.ask({
        title: '保存后金额会变化',
        message: '已有的付款记录不会改动，待付金额会按新的约定重新计算。',
        impact: { rows: impact.value, currency: next.currency },
        actions: [
          { value: 'back', label: '返回修改', role: 'cancel' },
          { value: 'save', label: '确认保存', role: 'primary' },
        ],
      })
      if (choice !== 'save') return false
    }
    return true
  }

  /** Returns true once the record is stored. Every other outcome keeps the input on screen. */
  async function save(): Promise<boolean> {
    if (saving.value || processing.value > 0) return false
    failure.value = null
    const parsed = parseItemForm(form.value, kind.value, ledger.today)
    errors.value = parsed.ok ? {} : parsed.errors
    if (!parsed.ok) return false

    const { values, depositPayment } = parsed
    const submitted = clone(form.value)
    const context = { operationId, now: new Date().toISOString(), today: ledger.today, createId }
    const change = (current: Item): Item => {
      const edited = applyValues(current, values, submitted, kind.value)
      return depositPayment
        ? recordPayment(edited, { ...depositPayment, target: DEPOSIT_TARGET, note: '' }, context)
        : edited
    }

    saving.value = true
    try {
      const next = change(base.value)
      if (!creating.value) assertEditAllowed(base.value, next)
      const overpaid = depositPayment && next.deposit !== null ? depositPayment.amount - next.deposit : 0
      if (!(await confirmAmounts(next, overpaid))) return false

      const photos = [...staged.value.values()]
      if (creating.value) await ledger.create(next, photos)
      else await ledger.update({ id: base.value.id, expectedRevision: base.value.revision, operationId, change, photos })
      finished = true
      clearTimeout(timer)
      ui.setUnsaved(draftKey, false)
      // The record is safe already; a draft that could not be removed is recognised next time.
      await deleteDraft(db, draftKey).catch(() => {})
      return true
    } catch (error) {
      if (error instanceof ConflictError) resolveConflict(error)
      else failure.value = describeError(error)
      return false
    } finally {
      saving.value = false
    }
  }

  function resolveConflict({ latest }: ConflictError): void {
    if (latest === null) {
      deletedElsewhere.value = true
      return
    }
    const theirs = formFromItem(latest, ledger.today)
    const merged = mergeForms(initial.value, form.value, theirs)
    base.value = latest
    if (options.mode === 'EDIT') kind.value = kindOf(latest)
    initial.value = theirs
    form.value = merged.form
    conflicts.value = merged.conflicts
  }

  /** Keeps the input when the record was deleted in another tab. */
  function continueAsNew(): void {
    const available = new Set([...ledger.photos.map((photo) => photo.id), ...staged.value.keys()])
    base.value = { ...base.value, id: createId() }
    form.value.photoIds = form.value.photoIds.filter((id) => available.has(id))
    creating.value = true
    deletedElsewhere.value = false
  }

  /** Asks what to do with unsaved input. Resolves to false when the user wants to stay. */
  async function confirmLeave(): Promise<boolean> {
    if (finished || !found) return true
    if (saving.value) return false
    if (!dirty.value) {
      await deleteDraft(db, draftKey).catch(() => {})
      return true
    }
    const choice = await ui.ask({
      title: '还没有保存',
      message: '可以先保留草稿，下次从同一个入口打开时继续填写。',
      actions: [
        { value: 'keep', label: '保留草稿', role: 'primary' },
        { value: 'discard', label: '放弃更改', role: 'destructive' },
        { value: 'stay', label: '继续填写', role: 'cancel' },
      ],
    })
    if (choice === 'keep') {
      await persistDraft()
      return true
    }
    if (choice !== 'discard') return false
    finished = true
    await deleteDraft(db, draftKey).catch(() => {})
    return true
  }

  return {
    found,
    kind,
    base,
    form,
    dirty,
    errors,
    failure,
    saving,
    creating,
    conflicts,
    deletedElsewhere,
    restoredDraft,
    draftFailed,
    stagedPreviews,
    processing,
    photoError,
    finance,
    impact,
    addPhotos,
    discardDraft,
    continueAsNew,
    confirmLeave,
    save,
  }
}

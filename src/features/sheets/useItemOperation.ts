import { computed, inject, ref, type InjectionKey, type Ref } from 'vue'
import type { OperationContext } from '@/domain/ledger'
import type { ItemView } from '@/domain/selectors'
import type { Item } from '@/domain/types'
import { createId } from '@/shared/id'
import { ConflictError, describeError } from '@/storage/errors'
import { useLedgerStore } from '@/stores/ledger'

/** True while a sheet saves and slides out: its content must not react to the change it just made. */
export const SHEET_HELD: InjectionKey<Ref<boolean>> = Symbol('sheet held')

/**
 * One opened sheet is one operation. Its id is fixed when the sheet opens, so double taps and
 * retries can never add a second entry. After a conflict the typed input stays, the amounts on
 * screen are already the current ones, and saving again applies the change to them.
 */
export function useItemOperation(view: () => ItemView) {
  const ledger = useLedgerStore()
  const operationId = createId()
  const held = inject(SHEET_HELD, () => ref(false), true)
  const itemId = view().item.id
  let seenRevision = view().item.revision
  const saving = ref(false)
  const failure = ref<string | null>(null)

  function context(): OperationContext {
    return { operationId, now: new Date().toISOString(), today: ledger.today, createId }
  }

  async function run(change: (item: Item, context: OperationContext) => Item): Promise<boolean> {
    if (saving.value) return false
    saving.value = true
    held.value = true
    failure.value = null
    try {
      const fixedContext = context()
      await ledger.update({
        id: itemId,
        expectedRevision: seenRevision,
        operationId,
        change: (current) => change(current, fixedContext),
      })
      return true
    } catch (error) {
      if (error instanceof ConflictError && error.latest) seenRevision = error.latest.revision
      held.value = false
      failure.value = describeError(error)
      return false
    } finally {
      saving.value = false
    }
  }

  /** The record as it would be after the change, or `null` while the input is not valid yet. */
  function preview(change: (item: Item, context: OperationContext) => Item) {
    return computed(() => {
      try {
        return change(view().item, context())
      } catch {
        return null
      }
    })
  }

  return { saving, failure, run, preview }
}

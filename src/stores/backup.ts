import { liveQuery } from 'dexie'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { buildFullBackup, buildLightBackup, readSnapshot, type BuiltBackup } from '@/backup/export'
import { confirmExport, evaluateBackup, markExport, rememberExport, snooze } from '@/backup/status'
import { createId } from '@/shared/id'
import { canShareFile, downloadFile, shareFile, type ShareOutcome } from '@/shared/share'
import { db } from '@/storage/db'
import {
  EMPTY_BACKUP_STATE,
  readMeta,
  writeMeta,
  type BackupFormat,
  type BackupState,
  type RestoreRecord,
} from '@/storage/meta'
import { useLedgerStore } from './ledger'

/** Generated files, their hand-over state and the reminders derived from both. */
export const useBackupStore = defineStore('backup', () => {
  const ledger = useLedgerStore()

  const state = ref<BackupState>(structuredClone(EMPTY_BACKUP_STATE))
  const lastRestore = ref<RestoreRecord | null>(null)
  const loaded = ref(false)

  /** Finished files stay in memory only, ready for a tap on "share" or "save". */
  const files = shallowRef<Record<BackupFormat, BuiltBackup | null>>({ light: null, full: null })
  const generating = ref<BackupFormat | null>(null)
  const progress = ref<{ done: number; total: number } | null>(null)

  /** Snoozes end at a time of day, so the clock also moves whenever the app comes back. */
  const checkedAt = shallowRef(new Date())
  const status = computed(() => {
    const at = ledger.now > checkedAt.value ? ledger.now : checkedAt.value
    const contents = { items: ledger.items, photos: ledger.photos, tombstones: ledger.tombstones }
    return evaluateBackup(contents, state.value, at, lastRestore.value)
  })

  /** The ledger revision right now, to tell whether a generated file is still up to date. */
  const currentRevision = ref(0)

  function start(): void {
    liveQuery(() =>
      Promise.all([readMeta(db, 'backup'), readMeta(db, 'lastRestore'), readMeta(db, 'ledger')]),
    ).subscribe({
      next: ([nextState, nextRestore, nextLedger]) => {
        state.value = nextState
        lastRestore.value = nextRestore
        currentRevision.value = nextLedger.revision
        loaded.value = true
      },
      error: () => {},
    })
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') checkedAt.value = new Date()
    })
  }

  /** Read-modify-write in one transaction, so two tabs cannot overwrite each other. */
  async function change(apply: (current: BackupState) => BackupState): Promise<void> {
    state.value = await db.transaction('rw', db.meta, async () => {
      const next = apply(await readMeta(db, 'backup'))
      await writeMeta(db, 'backup', next)
      return next
    })
  }

  async function generate(format: BackupFormat): Promise<BuiltBackup> {
    generating.value = format
    progress.value = null
    try {
      const options = { backupId: createId(), now: new Date(), appVersion: __APP_VERSION__ }
      const snapshot = await readSnapshot(db)
      const built =
        format === 'light'
          ? buildLightBackup(snapshot, options)
          : await buildFullBackup(db, snapshot, options, (done, total) => {
              progress.value = { done, total }
            })
      await change((current) => rememberExport(current, built.record))
      files.value = { ...files.value, [format]: built }
      return built
    } finally {
      generating.value = null
      progress.value = null
    }
  }

  function canShare(format: BackupFormat): boolean {
    const built = files.value[format]
    return built !== null && canShareFile(built.file)
  }

  /**
   * Must be called directly from a tap: the file is ready, and the share sheet opens before
   * anything is awaited. The result is recorded as a hand-over, never as a confirmation.
   */
  async function share(format: BackupFormat): Promise<ShareOutcome> {
    const built = files.value[format]
    if (!built) return 'FAILED'
    const outcome = await shareFile(built.file)
    const event = outcome === 'BLOCKED' ? 'FAILED' : outcome
    await change((current) => markExport(current, built.record.backupId, event))
    return outcome
  }

  async function save(format: BackupFormat): Promise<void> {
    const built = files.value[format]
    if (!built) return
    downloadFile(built.file)
    await change((current) => markExport(current, built.record.backupId, 'SAVED'))
  }

  async function confirm(backupId: string): Promise<void> {
    await change((current) => confirmExport(current, backupId, new Date().toISOString()))
  }

  async function snoozeFor(format: BackupFormat, days: number): Promise<void> {
    const until = new Date(Date.now() + days * 86_400_000).toISOString()
    checkedAt.value = new Date()
    await change((current) => snooze(current, format, until))
  }

  return {
    state,
    lastRestore,
    currentRevision,
    loaded,
    files,
    generating,
    progress,
    status,
    start,
    generate,
    canShare,
    share,
    save,
    confirm,
    snoozeFor,
  }
})

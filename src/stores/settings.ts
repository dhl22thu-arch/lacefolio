import { liveQuery } from 'dexie'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { db } from '@/storage/db'
import { DEFAULT_PREFERENCES, readMeta, writeMeta, type Preferences, type ThemePreference } from '@/storage/meta'

/** The theme name is mirrored here so that theme-init.js can apply it before the first paint. */
const THEME_KEY = 'lacefolio:theme'
const THEME_COLORS = { light: '#f8f3ec', dark: '#171214' }

export const useSettingsStore = defineStore('settings', () => {
  const preferences = ref<Preferences>({ ...DEFAULT_PREFERENCES })
  const backupEmail = ref('')
  const installHintDismissed = ref(true)

  function start(): void {
    liveQuery(() =>
      Promise.all([readMeta(db, 'preferences'), readMeta(db, 'backupEmail'), readMeta(db, 'installHintDismissed')]),
    ).subscribe({
      next: ([nextPreferences, nextEmail, nextDismissed]) => {
        preferences.value = { ...DEFAULT_PREFERENCES, ...nextPreferences }
        backupEmail.value = nextEmail
        installHintDismissed.value = nextDismissed
      },
      // Settings fall back to their defaults; the ledger store reports database problems.
      error: () => {},
    })
    darkScheme.addEventListener('change', () => applyTheme(preferences.value.theme))
    watch(() => preferences.value.theme, applyTheme)
  }

  async function setPreference<Key extends keyof Preferences>(key: Key, value: Preferences[Key]): Promise<void> {
    preferences.value = { ...preferences.value, [key]: value }
    await writeMeta(db, 'preferences', { ...preferences.value })
  }

  async function setBackupEmail(email: string): Promise<void> {
    backupEmail.value = email
    await writeMeta(db, 'backupEmail', email)
  }

  async function dismissInstallHint(): Promise<void> {
    installHintDismissed.value = true
    await writeMeta(db, 'installHintDismissed', true)
  }

  return { preferences, backupEmail, installHintDismissed, start, setPreference, setBackupEmail, dismissInstallHint }
})

const darkScheme = window.matchMedia('(prefers-color-scheme: dark)')

function applyTheme(theme: ThemePreference): void {
  const root = document.documentElement
  if (theme === 'system') delete root.dataset.theme
  else root.dataset.theme = theme
  try {
    if (theme === 'system') localStorage.removeItem(THEME_KEY)
    else localStorage.setItem(THEME_KEY, theme)
  } catch {
    // Only the first frame of the next launch would use the system theme.
  }
  const dark = theme === 'dark' || (theme === 'system' && darkScheme.matches)
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? THEME_COLORS.dark : THEME_COLORS.light)
}

<script setup lang="ts">
import { computed } from 'vue'
import { isAppleMobile, isStandalone } from '@/composables/viewport'
import { useBackupStore } from '@/stores/backup'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'
import AppIcon from './AppIcon.vue'
import type { IconName } from './icons'

/** At most one notice at a time, the most important first, so the list below stays in view. */
const ui = useUiStore()
const ledger = useLedgerStore()
const settings = useSettingsStore()
const backup = useBackupStore()

const SNOOZE_DAYS = 3
const insecure = !window.isSecureContext
const browserTab = isAppleMobile() && !isStandalone()

interface Notice {
  key: string
  icon: IconName
  title: string
  text: string
  tone: 'plain' | 'warning'
  action?: { label: string; to?: string; run?: () => void }
  dismiss?: { label: string; run: () => void }
}

async function applyUpdate(): Promise<void> {
  if (ui.hasUnsavedEdits) {
    const choice = await ui.ask({
      title: '现在更新吗？',
      message: '还有内容没有保存。更新会重新载入页面，已输入的内容会保留为草稿。',
      actions: [
        { value: 'later', label: '稍后', role: 'cancel' },
        { value: 'update', label: '更新', role: 'primary' },
      ],
    })
    if (choice !== 'update') return
  }
  ui.applyUpdate?.()
}

const notice = computed<Notice | null>(() => {
  if (ledger.failure) {
    return {
      key: 'failure',
      icon: 'alert',
      title: '账本连接中断',
      text: ledger.failure,
      tone: 'warning',
      action: { label: '重新连接', run: () => void ledger.reconnect() },
    }
  }
  if (insecure) {
    return {
      key: 'insecure',
      icon: 'alert',
      title: '当前不是安全连接',
      text: '请通过 HTTPS 网址打开，否则离线使用、照片和备份功能无法工作。',
      tone: 'warning',
    }
  }
  if (ui.reloadPending) {
    return {
      key: 'reload',
      icon: 'restore',
      title: '新版本已启用',
      text: '重新载入后即可使用。',
      tone: 'plain',
      action: { label: '重新载入', run: () => window.location.reload() },
    }
  }
  if (ui.applyUpdate) {
    return {
      key: 'update',
      icon: 'restore',
      title: '新版本已准备好',
      text: '更新只替换应用本身，不会改动账本。',
      tone: 'plain',
      action: { label: '更新', run: () => void applyUpdate() },
    }
  }
  if (backup.loaded && backup.status.suggestion) {
    const format = backup.status.suggestion
    return {
      key: `backup-${format}`,
      icon: 'backup',
      title: format === 'full' ? '建议做一次完整备份' : '建议备份账本',
      text:
        format === 'full'
          ? `有 ${backup.status.photos} 张照片的变动还没有备份。`
          : `有 ${backup.status.records} 条记录的更改还没有备份。`,
      tone: 'plain',
      action: { label: '去备份', to: '/backup' },
      dismiss: { label: `${SNOOZE_DAYS} 天后提醒`, run: () => void backup.snoozeFor(format, SNOOZE_DAYS) },
    }
  }
  if (browserTab && !settings.installHintDismissed) {
    return {
      key: 'install',
      icon: 'phone',
      title: '先添加到主屏幕',
      text: '主屏幕版本和 Safari 里的账本可能互不相通，建议安装后再开始记录。',
      tone: 'plain',
      action: { label: '查看步骤', to: '/help' },
      dismiss: { label: '知道了', run: () => void settings.dismissInstallHint() },
    }
  }
  return null
})
</script>

<template>
  <aside v-if="notice" :key="notice.key" class="announcement" :class="`announcement--${notice.tone}`" aria-label="提醒">
    <AppIcon :name="notice.icon" :size="22" class="announcement__icon" />
    <div class="announcement__body">
      <p class="announcement__title">{{ notice.title }}</p>
      <p class="announcement__text">{{ notice.text }}</p>
      <p v-if="notice.action || notice.dismiss" class="announcement__actions">
        <RouterLink v-if="notice.action?.to" :to="notice.action.to" class="text-button">{{
          notice.action.label
        }}</RouterLink>
        <button v-else-if="notice.action" type="button" class="text-button" @click="notice.action.run?.()">
          {{ notice.action.label }}
        </button>
        <button
          v-if="notice.dismiss"
          type="button"
          class="text-button announcement__dismiss"
          @click="notice.dismiss.run()"
        >
          {{ notice.dismiss.label }}
        </button>
      </p>
    </div>
  </aside>
</template>

<style scoped>
.announcement {
  display: flex;
  gap: 12px;
  margin-bottom: 14px;
  padding: 13px 16px 5px;
  border-radius: var(--radius-card);
  background: var(--accent-soft);
}

.announcement--warning {
  background: var(--warning-soft);
}

.announcement__icon {
  color: var(--accent-text);
}

.announcement--warning .announcement__icon {
  color: var(--warning);
}

.announcement__body {
  flex: 1;
  min-width: 0;
  padding-bottom: 8px;
}

.announcement__title {
  font-weight: 650;
}

.announcement__text {
  margin-top: 1px;
  font-size: var(--fs-sub);
}

.announcement__actions {
  display: flex;
  gap: 16px;
  margin: 2px 0 -8px -6px;
}

.announcement__dismiss {
  color: var(--text);
  font-weight: 450;
  opacity: 0.82;
}
</style>

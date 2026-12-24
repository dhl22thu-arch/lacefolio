<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import NavBar from '@/components/NavBar.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { CURRENCY_LABELS } from '@/domain/labels'
import { CURRENCIES } from '@/domain/types'
import { useCalendarExport } from '@/features/item/useItemActions'
import StorageCard from '@/features/settings/StorageCard.vue'
import { hasActiveDeadline } from '@/reports/ics'
import { goBack } from '@/router'
import type { ThemePreference } from '@/storage/meta'
import { useBackupStore } from '@/stores/backup'
import { useLedgerStore } from '@/stores/ledger'
import { useSettingsStore } from '@/stores/settings'

const settings = useSettingsStore()
const ledger = useLedgerStore()
const backup = useBackupStore()
const version = __APP_VERSION__

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]
const currencyOptions = CURRENCIES.map((value) => ({ value, label: CURRENCY_LABELS[value] }))

const unprotected = computed(() => backup.status.records + backup.status.photos)
const deadlines = computed(() => ledger.planViews.filter(hasActiveDeadline))
const exportCalendar = useCalendarExport()
</script>

<template>
  <div class="page">
    <NavBar title="设置" back="返回" @back="goBack('/')" />

    <section class="section first">
      <h2 class="group-title">外观</h2>
      <div class="card card--padded">
        <SegmentedControl
          :model-value="settings.preferences.theme"
          label="外观"
          :options="themeOptions"
          @update:model-value="settings.setPreference('theme', $event)"
        />
      </div>
    </section>

    <section class="section">
      <h2 class="group-title">新记录的默认币种</h2>
      <div class="card card--padded">
        <SegmentedControl
          :model-value="settings.preferences.defaultCurrency"
          label="默认币种"
          :options="currencyOptions"
          @update:model-value="settings.setPreference('defaultCurrency', $event)"
        />
      </div>
    </section>

    <section class="section">
      <h2 class="group-title">备份与恢复</h2>
      <div class="list">
        <RouterLink to="/backup" class="row">
          <AppIcon name="backup" :size="22" class="row__icon" />
          <span class="row__main">
            <span class="row__title">备份中心</span>
            <span class="row__hint">{{ unprotected > 0 ? '有更改还没有备份' : '没有未备份的更改' }}</span>
          </span>
          <AppIcon name="chevronRight" :size="18" class="row__chevron" />
        </RouterLink>
        <RouterLink to="/backup/restore" class="row">
          <AppIcon name="restore" :size="22" class="row__icon" /><span class="row__main">从备份恢复</span>
          <AppIcon name="chevronRight" :size="18" class="row__chevron" />
        </RouterLink>
      </div>
    </section>

    <section class="section">
      <h2 class="group-title">日历</h2>
      <div class="list">
        <button type="button" class="row" :disabled="deadlines.length === 0" @click="exportCalendar(deadlines)">
          <AppIcon name="calendar" :size="22" class="row__icon" />
          <span class="row__main">
            <span class="row__title">导出全部截止日（.ics）</span>
            <span class="row__hint">{{
              deadlines.length > 0 ? `${deadlines.length} 个还没补完的尾款截止日` : '目前没有需要提醒的截止日'
            }}</span>
          </span>
        </button>
      </div>
      <p class="group-note">应用关闭时不会发送通知。需要系统提醒时，可以把截止日导入日历。</p>
    </section>

    <section class="section">
      <h2 class="group-title">这台设备</h2>
      <StorageCard />
    </section>

    <section class="section">
      <h2 class="group-title">关于</h2>
      <div class="list">
        <RouterLink to="/help" class="row">
          <AppIcon name="info" :size="22" class="row__icon" /><span class="row__main">安装与使用说明</span>
          <AppIcon name="chevronRight" :size="18" class="row__chevron" />
        </RouterLink>
        <div class="row">
          <AppIcon name="dress" :size="22" class="row__icon" /><span class="row__main">版本</span>
          <span class="row__value">{{ version }}</span>
        </div>
      </div>
      <p class="group-note">没有账号、统计和广告。账本只保存在这台设备上，除非你自己导出。</p>
    </section>
  </div>
</template>

<style scoped>
.first {
  margin-top: 10px;
}

.row:disabled {
  opacity: 0.55;
}
</style>

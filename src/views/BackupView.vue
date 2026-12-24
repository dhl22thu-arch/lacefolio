<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import NavBar from '@/components/NavBar.vue'
import { formatTimestamp } from '@/domain/dates'
import BackupFormatCard from '@/features/backup/BackupFormatCard.vue'
import MailboxCard from '@/features/backup/MailboxCard.vue'
import { downloadCsv, type CsvReport } from '@/reports/download'
import { goBack } from '@/router'
import type { BackupFormat } from '@/storage/meta'
import { useBackupStore } from '@/stores/backup'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

const backup = useBackupStore()
const ledger = useLedgerStore()
const ui = useUiStore()

const coverage = computed(() => [
  {
    key: 'records',
    label: '记录',
    pending: backup.status.records,
    text: backup.status.records > 0 ? `${backup.status.records} 条更改还没有备份` : '没有未备份的更改',
  },
  {
    key: 'photos',
    label: '照片',
    pending: backup.status.photos,
    text: backup.status.photos > 0 ? `${backup.status.photos} 张变动还没有完整备份` : '没有未备份的变动',
  },
])

function confirmedText(format: BackupFormat): string {
  const confirmation = backup.state.confirmed[format]
  return confirmation ? `${formatTimestamp(confirmation.exportedAt)} 的备份` : '还没有确认过'
}

function exportCsv(report: CsvReport): void {
  downloadCsv(report, ledger.views)
  ui.toast('已发起保存')
}
</script>

<template>
  <div class="page">
    <NavBar title="备份中心" back="返回" @back="goBack('/')" />

    <section class="promise card">
      <AppIcon name="backup" :size="26" class="promise__icon" />
      <div>
        <p class="promise__text">账本保存在这台设备上。清除网站数据或更换设备前，请先备份。</p>
        <p class="promise__detail">系统空间不足时也可能清理网站数据。单独保存的备份可以把账本恢复回来。</p>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">保护情况</h2>
      <div class="card card--padded">
        <ul class="coverage">
          <li v-for="entry in coverage" :key="entry.key" :class="{ 'is-pending': entry.pending > 0 }">
            <AppIcon :name="entry.pending > 0 ? 'alert' : 'checkCircle'" :size="22" />
            <span class="coverage__label">{{ entry.label }}</span>
            <span>{{ entry.text }}</span>
          </li>
        </ul>
        <dl class="confirmed">
          <div>
            <dt>最近确认的轻量备份</dt>
            <dd>{{ confirmedText('light') }}</dd>
          </div>
          <div>
            <dt>最近确认的完整备份</dt>
            <dd>{{ confirmedText('full') }}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">生成备份</h2>
      <div class="stack">
        <BackupFormatCard format="light" />
        <BackupFormatCard format="full" />
        <p class="notice notice--warning">
          <AppIcon name="alert" :size="20" />
          <span>备份文件没有加密，里面有裙名、价格和付款记录。请只发给自己，或存放在可信任的地方。</span>
        </p>
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">发到自己的邮箱</h2>
      <MailboxCard />
    </section>

    <section class="section">
      <h2 class="section-title">恢复与报表</h2>
      <div class="list">
        <RouterLink to="/backup/restore" class="row">
          <AppIcon name="restore" :size="22" class="row__icon" /><span class="row__main">从备份恢复</span>
          <AppIcon name="chevronRight" :size="18" class="row__chevron" />
        </RouterLink>
        <button type="button" class="row" :disabled="ledger.items.length === 0" @click="exportCsv('items')">
          <AppIcon name="list" :size="22" class="row__icon" /><span class="row__main">导出记录表格（.csv）</span>
        </button>
        <button type="button" class="row" :disabled="ledger.items.length === 0" @click="exportCsv('ledger')">
          <AppIcon name="coin" :size="22" class="row__icon" /><span class="row__main">导出付款流水（.csv）</span>
        </button>
      </div>
      <p class="group-note">表格方便查看和打印，但不能用来恢复账本。</p>
    </section>
  </div>
</template>

<style scoped>
.promise {
  display: flex;
  gap: 14px;
  margin-top: 6px;
  padding: 16px;
  background: var(--accent-soft);
}

.promise__icon {
  color: var(--accent-text);
}

.promise__text {
  font-weight: 650;
  line-height: 1.5;
}

.promise__detail {
  margin-top: 4px;
  font-size: var(--fs-foot);
}

.coverage {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}

.coverage li {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
}

.coverage svg {
  color: var(--success);
}

.coverage .is-pending svg {
  color: var(--warning);
}

.coverage__label {
  font-weight: 650;
}

.confirmed {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--stitch);
  font-size: var(--fs-sub);
}

.confirmed > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 12px;
}

.confirmed dt {
  color: var(--text-2);
}

.confirmed dd {
  font-variant-numeric: tabular-nums;
}
</style>

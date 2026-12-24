<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import StatusPill, { type Tone } from '@/components/StatusPill.vue'
import { EXPORT_STATE_LABELS } from '@/backup/status'
import { isAppleMobile } from '@/composables/viewport'
import { formatTimestamp } from '@/domain/dates'
import { formatBytes } from '@/shared/bytes'
import type { BackupFormat, ExportState } from '@/storage/meta'
import { useBackupStore } from '@/stores/backup'
import { useUiStore } from '@/stores/ui'

/**
 * Preview and hand-over of the last generated file. The details come from the stored record, so
 * a backup can still be confirmed after iOS reloaded the app while the mail was being sent.
 */
const props = defineProps<{ format: BackupFormat }>()
const backup = useBackupStore()
const ui = useUiStore()

/** Many mail providers stop somewhere around this size. */
const LARGE_ATTACHMENT = 20 * 1024 * 1024

const record = computed(() => backup.state.latest[props.format])
const built = computed(() => {
  const file = backup.files[props.format]
  return file && file.record.backupId === record.value?.backupId ? file : null
})
const shareable = computed(() => built.value !== null && backup.canShare(props.format))
/** The iOS share sheet can save to Files as well, which also works where downloads do not. */
const savesFromShareSheet = isAppleMobile()
const outdated = computed(() => record.value !== null && backup.currentRevision > record.value.revision)

const TONES: Record<ExportState, Tone> = {
  GENERATED: 'neutral',
  SHARED: 'accent',
  SAVED: 'accent',
  CANCELLED: 'neutral',
  FAILED: 'warning',
  CONFIRMED: 'success',
}

const facts = computed(() => {
  const current = record.value
  if (!current) return []
  const { counts } = current
  return [
    { label: '格式', text: current.format === 'full' ? '完整备份（.zip）' : '轻量备份（.json）' },
    { label: '照片', text: current.format === 'full' ? `包含 ${counts.photos} 张` : '不含照片' },
    { label: '记录', text: `${counts.items} 条：计划 ${counts.plans}、心愿 ${counts.wishes}、衣橱 ${counts.owned}、已取消 ${counts.cancelled}` },
    { label: '付款流水', text: `${counts.entries} 笔` },
    { label: '文件大小', text: formatBytes(current.byteSize) },
    { label: '生成时间', text: formatTimestamp(current.exportedAt) },
    { label: '账本版本', text: `第 ${current.revision} 版` },
  ]
})

/** Called straight from the tap: the file is ready, so the share sheet can open at once. */
async function share(): Promise<void> {
  const outcome = await backup.share(props.format)
  if (outcome === 'SHARED') ui.toast('已交给系统分享。收到邮件后，请回来确认。')
  if (outcome === 'CANCELLED') ui.toast('已取消分享，备份状态没有改变。')
  if (outcome === 'BLOCKED') ui.toast('系统没有允许这次分享，请再点一次，或改用“保存到文件”。', 'danger')
  if (outcome === 'FAILED') ui.toast('分享没有成功，请先保存到文件，再到邮件里添加附件。', 'danger')
}

async function save(): Promise<void> {
  await backup.save(props.format)
  ui.toast('已发起保存。请在“文件”里看到它之后，再回来确认。')
}

async function confirm(): Promise<void> {
  if (!record.value) return
  await backup.confirm(record.value.backupId)
  ui.toast('已确认这份备份', 'success')
}
</script>

<template>
  <div v-if="record" class="file">
    <p class="file__head">
      <AppIcon name="file" :size="22" class="file__icon" />
      <span class="file__name">{{ record.fileName }}</span>
    </p>
    <dl class="file__facts">
      <div>
        <dt>状态</dt>
        <dd>
          <StatusPill :tone="TONES[record.state]" :icon="record.state === 'CONFIRMED' ? 'checkCircle' : 'info'">{{
            EXPORT_STATE_LABELS[record.state]
          }}</StatusPill>
        </dd>
      </div>
      <div v-for="fact in facts" :key="fact.label">
        <dt>{{ fact.label }}</dt>
        <dd>{{ fact.text }}</dd>
      </div>
    </dl>
    <p v-if="format === 'full' && record.counts.photosMissing > 0" class="notice notice--warning">
      <AppIcon name="alert" :size="20" />
      <span>有 {{ record.counts.photosMissing }} 张照片在这台设备上已经缺失，无法放进备份。</span>
    </p>
    <p v-if="outdated && record.state !== 'CONFIRMED'" class="file__note">
      生成之后账本又有改动。确认这份备份后，新的改动仍会显示为未备份。
    </p>

    <template v-if="built">
      <p v-if="built.file.size > LARGE_ATTACHMENT" class="notice">
        <AppIcon name="info" :size="20" />
        <span>文件比较大，部分邮箱可能不接受。可以保存到“文件”，再另外发送一份轻量备份。</span>
      </p>
      <p v-if="!shareable" class="notice">
        <AppIcon name="info" :size="20" />
        <span>当前浏览器不能直接分享这个文件。请先保存到文件，再到邮件里手动添加附件。</span>
      </p>
      <div class="file__actions">
        <button v-if="shareable" type="button" class="button button--primary button--block" @click="share">
          <AppIcon name="mail" :size="20" />分享到邮件
        </button>
        <button type="button" class="button button--block" :class="{ 'button--primary': !shareable }" @click="save">
          <AppIcon name="download" :size="20" />保存到文件
        </button>
      </div>
      <p v-if="shareable && savesFromShareSheet" class="file__note">
        在 iPhone 上，也可以点“分享到邮件”，再选择“存储到文件”。
      </p>
    </template>
    <p v-else-if="record.state !== 'CONFIRMED'" class="file__note">应用重新打开过，如需再次发送，请重新生成。</p>

    <button
      v-if="record.handedOver && record.state !== 'CONFIRMED'"
      type="button"
      class="button button--soft button--block"
      @click="confirm"
    >
      <AppIcon name="checkCircle" :size="20" />我已确认收到或保存
    </button>
  </div>
</template>

<style scoped>
.file {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 14px;
  border-radius: 18px;
  background: var(--elevated);
  box-shadow: inset 0 0 0 1px var(--separator);
}

.file__head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.file__icon {
  flex: none;
  color: var(--accent-text);
}

.file__name {
  min-width: 0;
  font-size: var(--fs-foot);
  font-weight: 600;
  letter-spacing: -0.01em;
}

.file__facts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  font-size: var(--fs-sub);
}

.file__facts > div {
  display: grid;
  grid-template-columns: 5em minmax(0, 1fr);
  gap: 8px;
}

.file__facts dt {
  color: var(--text-2);
}

.file__facts dd {
  font-variant-numeric: tabular-nums;
}

.file__note {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.file__actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
</style>

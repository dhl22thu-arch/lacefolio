<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import ProgressBar from '@/components/ProgressBar.vue'
import { describeError } from '@/storage/errors'
import type { BackupFormat } from '@/storage/meta'
import { useBackupStore } from '@/stores/backup'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import BackupFileCard from './BackupFileCard.vue'

/** One backup format: what it contains, the button that creates it and the resulting file. */
const props = defineProps<{ format: BackupFormat }>()
const backup = useBackupStore()
const ledger = useLedgerStore()
const ui = useUiStore()

const isFull = computed(() => props.format === 'full')
const busy = computed(() => backup.generating === props.format)
const hasRecord = computed(() => backup.state.latest[props.format] !== null)

async function generate(): Promise<void> {
  try {
    await backup.generate(props.format)
  } catch (error) {
    ui.toast(describeError(error), 'danger')
  }
}
</script>

<template>
  <section class="card card--padded format" :aria-label="isFull ? '完整备份' : '轻量备份'">
    <h3 class="format__title">
      {{ isFull ? '完整备份' : '轻量备份' }}
      <span class="format__type">{{ isFull ? '.zip' : '.json' }}</span>
      <span class="format__photos">{{ isFull ? `含 ${ledger.photos.length} 张照片` : '不含照片' }}</span>
    </h3>
    <p class="muted format__text">
      {{
        isFull
          ? '全部记录加上应用里保存的每一张照片，适合换手机前或隔一段时间存一份。'
          : '全部记录、付款流水和设置，文件很小，适合经常发到自己的邮箱。'
      }}
    </p>
    <BackupFileCard :format="format" />
    <div v-if="busy" role="status" class="format__progress">
      <ProgressBar v-if="backup.progress" :value="backup.progress.done / Math.max(backup.progress.total, 1)" />
      <p class="muted foot">
        {{ backup.progress ? `正在打包照片 ${backup.progress.done} / ${backup.progress.total}` : '正在生成…' }}
      </p>
    </div>
    <button
      type="button"
      class="button button--block"
      :class="{ 'button--soft': !hasRecord }"
      :disabled="backup.generating !== null"
      @click="generate"
    >
      <AppIcon name="backup" :size="20" />{{ busy ? '正在生成…' : hasRecord ? '重新生成' : '生成备份' }}
    </button>
  </section>
</template>

<style scoped>
.format {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}

.format__title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 8px;
  font-size: var(--fs-headline);
  font-weight: 650;
}

.format__type {
  color: var(--text-2);
  font-size: var(--fs-sub);
  font-weight: 450;
}

.format__photos {
  margin-left: auto;
  color: var(--accent-text);
  font-size: var(--fs-foot);
  font-weight: 600;
}

.format__text {
  font-size: var(--fs-sub);
}

.format__progress {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
}
</style>

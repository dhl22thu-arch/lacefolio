<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { readSnapshot } from '@/backup/export'
import { BackupError } from '@/backup/format'
import { parseBackupFile, type ParsedBackup } from '@/backup/import'
import { commitRestore, previewRestore, type RestorePreview } from '@/backup/restore'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import NavBar from '@/components/NavBar.vue'
import { formatTimestamp } from '@/domain/dates'
import type { CurrencyTotals } from '@/domain/money'
import { totalsEntries } from '@/domain/selectors'
import BackupFormatCard from '@/features/backup/BackupFormatCard.vue'
import { goBack } from '@/router'
import { db } from '@/storage/db'
import { describeError } from '@/storage/errors'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

/** Choose a file, check everything in it, show what would happen, and only then replace the ledger. */
const ledger = useLedgerStore()
const ui = useUiStore()

type Step = 'CHOOSE' | 'CHECKING' | 'PREVIEW' | 'RESTORING' | 'DONE'
const step = ref<Step>('CHOOSE')
const failure = ref<string | null>(null)
const parsed = shallowRef<ParsedBackup | null>(null)
const preview = shallowRef<RestorePreview | null>(null)

const document = computed(() => parsed.value?.document ?? null)
const hasLocalData = computed(() => (preview.value?.local.items ?? 0) > 0)
const isEmptyRestore = computed(() => document.value?.counts.items === 0)
const amounts = computed(() => {
  const list = (label: string, totals: CurrencyTotals) => ({ label, totals: totalsEntries(totals) })
  return preview.value ? [list('已付净额', preview.value.netPaid), list('全部待付', preview.value.outstanding)] : []
})

const localWarning = computed(() => {
  const local = preview.value?.local
  if (!local) return ''
  const lost = [
    local.newer > 0 ? `其中 ${local.newer} 条比备份更新` : '',
    local.onlyHere > 0 ? `${local.onlyHere} 条不在备份里` : '',
  ].filter(Boolean)
  return [
    `这台设备上已有 ${local.items} 条记录，恢复会整体替换它们。`,
    lost.length > 0 ? `${lost.join('，')}，这些内容会丢失。` : '',
    '本机照片不会删除。',
  ].join('')
})

async function choose(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  failure.value = null
  step.value = 'CHECKING'
  try {
    parsed.value = await parseBackupFile(file)
    preview.value = previewRestore(parsed.value, await readSnapshot(db))
    step.value = 'PREVIEW'
  } catch (error) {
    failure.value = error instanceof BackupError ? `${error.message}当前账本没有任何改动。` : describeError(error)
    parsed.value = null
    step.value = 'CHOOSE'
  }
}

async function restore(): Promise<void> {
  const backup = parsed.value
  const current = preview.value
  if (!backup || !current || step.value !== 'PREVIEW') return
  if (hasLocalData.value) {
    const { newer, onlyHere, items } = current.local
    const risks = [
      newer > 0 ? `${newer} 条记录比备份更新，会退回到备份里的内容。` : '',
      onlyHere > 0 ? `${onlyHere} 条记录不在备份里，会被移除。` : '',
    ].filter(Boolean)
    const choice = await ui.ask({
      title: '用这份备份替换当前账本？',
      message: `当前的 ${items} 条记录会被备份内容替换。\n${risks.join('\n')}\n本机照片不会删除。`.replace(/\n+/g, '\n'),
      actions: [
        { value: 'back', label: '先不恢复', role: 'cancel' },
        { value: 'restore', label: '替换并恢复', role: 'destructive' },
      ],
    })
    if (choice !== 'restore') return
  }
  failure.value = null
  step.value = 'RESTORING'
  try {
    await commitRestore(db, backup, { expectedRevision: current.localRevision, now: new Date().toISOString() })
    step.value = 'DONE'
  } catch (error) {
    failure.value = describeError(error)
    // The ledger moved on after the preview, for example in another tab: show the current situation.
    if (error instanceof BackupError && error.code === 'LEDGER_CHANGED') {
      preview.value = previewRestore(backup, await readSnapshot(db))
    }
    step.value = 'PREVIEW'
  }
}

function startOver(): void {
  parsed.value = null
  preview.value = null
  failure.value = null
  step.value = 'CHOOSE'
}
</script>

<template>
  <div class="page">
    <NavBar title="从备份恢复" back="返回" @back="goBack('/backup')" />

    <p v-if="failure" class="notice notice--danger failure" role="alert">
      <AppIcon name="alert" :size="20" />
      <span>{{ failure }}</span>
    </p>

    <template v-if="step === 'CHOOSE' || step === 'CHECKING'">
      <section class="card card--padded choose">
        <h2>选择备份文件</h2>
        <ol class="guide">
          <li>在“邮件”里打开那封备份邮件，轻点附件下载。</li>
          <li>长按附件，选择“存储到文件”。</li>
          <li>回到这里，选择刚才存好的 .json 或 .zip 文件。</li>
        </ol>
        <label class="button button--primary button--block" :class="{ 'is-busy': step === 'CHECKING' }">
          <input
            type="file"
            class="sr-only"
            accept=".json,.zip,application/json,application/zip"
            :disabled="step === 'CHECKING'"
            @change="choose"
          />
          <AppIcon name="file" :size="20" />{{ step === 'CHECKING' ? '正在检查文件…' : '选择文件' }}
        </label>
        <p class="foot muted">先检查和预览，确认之后才会改动账本。不需要登录邮箱。</p>
      </section>
      <p class="sr-only" role="status">{{ step === 'CHECKING' ? '正在检查备份文件' : '' }}</p>
    </template>

    <template v-else-if="step === 'PREVIEW' || step === 'RESTORING'">
      <template v-if="document && preview">
        <section class="card card--padded">
          <h2 class="heading">备份内容</h2>
          <dl class="facts">
            <div>
              <dt>备份时间</dt>
              <dd>{{ formatTimestamp(document.exportedAt) }}</dd>
            </div>
            <div>
              <dt>格式</dt>
              <dd>{{ document.format === 'full' ? '完整备份' : '轻量备份，不含照片' }}</dd>
            </div>
            <div>
              <dt>记录</dt>
              <dd>
                {{ document.counts.items }} 条：计划 {{ document.counts.plans }}、心愿 {{ document.counts.wishes }}、衣橱
                {{ document.counts.owned }}、已取消 {{ document.counts.cancelled }}
              </dd>
            </div>
            <div>
              <dt>付款流水</dt>
              <dd>{{ document.counts.entries }} 笔</dd>
            </div>
            <div v-for="row in amounts" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd>
                <span v-for="total in row.totals" :key="total.currency" class="facts__line">
                  <MoneyText :amount="total.amount" :currency="total.currency" />
                </span>
                <span v-if="row.totals.length === 0">无</span>
                <span v-if="row.label === '全部待付' && preview.unconfirmed > 0" class="facts__line muted"
                  >另有 {{ preview.unconfirmed }} 条金额待确认</span
                >
              </dd>
            </div>
          </dl>
        </section>

        <section class="card card--padded block">
          <h2 class="heading">照片</h2>
          <p v-if="preview.photos.referenced === 0">备份里的记录没有照片。</p>
          <template v-else>
            <p>
              记录共用到 {{ preview.photos.referenced }} 张：文件里有 {{ preview.photos.included }} 张<template
                v-if="preview.photos.local > 0"
                >，本机还保留着 {{ preview.photos.local }} 张</template
              >。
            </p>
            <p v-if="document.format === 'light'" class="muted foot">
              轻量备份不含照片，无法从这个文件找回照片。本机已有的同一张照片会自动对应回来。
            </p>
            <p v-if="preview.photos.missing > 0" class="notice notice--warning">
              <AppIcon name="alert" :size="20" />
              <span>有 {{ preview.photos.missing }} 张照片找不到，会显示占位图。如果有完整备份，建议改用完整备份。</span>
            </p>
          </template>
        </section>

        <section v-if="hasLocalData" class="block">
          <p class="notice notice--warning">
            <AppIcon name="alert" :size="20" />
            <span>{{ localWarning }}</span>
          </p>
          <h2 class="group-title safety">建议先给当前账本做一份完整备份</h2>
          <BackupFormatCard format="full" />
        </section>

        <p v-if="isEmptyRestore" class="notice notice--warning block">
          <AppIcon name="alert" :size="20" /><span>这份备份里没有任何记录。</span>
        </p>
        <div class="actions">
          <button
            type="button"
            class="button button--block"
            :class="hasLocalData ? 'button--danger' : 'button--primary'"
            :disabled="step === 'RESTORING'"
            @click="restore"
          >
            <AppIcon name="restore" :size="20" />{{
              step === 'RESTORING' ? '正在恢复…' : hasLocalData ? '替换当前账本并恢复' : '恢复到这台设备'
            }}
          </button>
          <button type="button" class="button button--block" :disabled="step === 'RESTORING'" @click="startOver">
            取消，换一个文件
          </button>
        </div>
      </template>
    </template>

    <section v-else class="card card--padded done" role="status">
      <AppIcon name="checkCircle" :size="44" class="done__icon" />
      <h2>账本已恢复</h2>
      <p>现在共有 {{ ledger.items.length }} 条记录，金额已按记录重新计算。</p>
      <p class="muted foot">恢复不等于备份。之后如有新的改动，请记得重新备份。</p>
      <button type="button" class="button button--primary button--block" @click="$router.replace('/')">打开定尾计划</button>
    </section>
  </div>
</template>

<style scoped>
.failure {
  margin: 6px 0 14px;
}

.choose {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  margin-top: 6px;
}

.choose h2,
.heading {
  font-size: var(--fs-headline);
  font-weight: 650;
}

.guide {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding-left: 1.3em;
  font-size: var(--fs-sub);
  list-style: decimal;
}

.guide li::marker {
  color: var(--accent-text);
  font-weight: 650;
}

label.button:has(:focus-visible) {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.is-busy {
  opacity: 0.6;
}

.facts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 9px;
  margin-top: 12px;
  font-size: var(--fs-sub);
}

.facts > div {
  display: grid;
  grid-template-columns: 5em minmax(0, 1fr);
  gap: 8px;
}

.facts dt {
  color: var(--text-2);
}

.facts dd {
  font-variant-numeric: tabular-nums;
}

.facts__line {
  display: block;
}

.block {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  margin-top: 14px;
  font-size: var(--fs-sub);
}

.safety {
  margin: 8px 4px 0;
}

.actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  margin-top: 20px;
}

.done {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  justify-items: center;
  gap: 10px;
  margin-top: 24px;
  padding: 28px 20px 20px;
  text-align: center;
}

.done h2 {
  font-size: var(--fs-title);
}

.done__icon {
  color: var(--success);
}

.done .button {
  margin-top: 10px;
}
</style>

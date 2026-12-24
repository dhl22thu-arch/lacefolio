<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import TextField from '@/components/fields/TextField.vue'
import { deviceTimeZone, localDateInZone } from '@/domain/dates'
import { copyText } from '@/shared/share'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

/**
 * Optional helper for sending a backup to oneself. The address is only stored on this device,
 * never verified and never exported.
 */
const settings = useSettingsStore()
const ui = useUiStore()

const address = ref(settings.backupEmail)
watch(
  () => settings.backupEmail,
  (value) => (address.value = value),
)
const trimmed = computed(() => address.value.trim())
const valid = computed(() => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed.value))
const error = ref<string | undefined>()
watch(address, () => (error.value = undefined))

const subject = `【蕾丝手账】数据备份 ${localDateInZone(new Date(), deviceTimeZone())}`

async function store(): Promise<void> {
  if (trimmed.value === settings.backupEmail) return
  if (trimmed.value !== '' && !valid.value) {
    error.value = '邮箱地址看起来不完整，请检查后再保存'
    return
  }
  await settings.setBackupEmail(trimmed.value)
  ui.toast(trimmed.value === '' ? '已移除备份邮箱' : '已保存在这台设备上', 'success')
}

async function remove(): Promise<void> {
  address.value = ''
  await store()
}

async function copy(text: string, message: string): Promise<void> {
  if (await copyText(text)) {
    ui.toast(message, 'success')
    return
  }
  await ui.ask({
    title: '没能自动复制，请长按下面的文字',
    message: text,
    actions: [{ value: 'close', label: '好', role: 'cancel' }],
  })
}
</script>

<template>
  <div>
    <div class="list">
      <TextField
        v-model="address"
        label="备份邮箱"
        type="email"
        placeholder="可选，填自己的邮箱"
        :error="error"
        hint="只保存在这台设备上，方便复制。不会验证，也不会写进备份。"
        @focusout="store"
      />
      <button
        v-if="settings.backupEmail"
        type="button"
        class="row"
        @click="copy(settings.backupEmail, '已复制邮箱地址')"
      >
        <AppIcon name="copy" :size="22" class="row__icon" /><span class="row__main">复制邮箱地址</span>
      </button>
      <button v-if="settings.backupEmail" type="button" class="row row--danger" @click="remove">
        <AppIcon name="trash" :size="22" class="row__icon" /><span class="row__main row__title">移除备份邮箱</span>
      </button>
      <button type="button" class="row" @click="copy(subject, '已复制邮件主题')">
        <AppIcon name="mail" :size="22" class="row__icon" />
        <span class="row__main">
          <span class="row__title">复制建议主题</span>
          <span class="row__hint">{{ subject }}</span>
        </span>
      </button>
    </div>
    <ol class="steps">
      <li>先在上面生成备份，核对内容和大小。</li>
      <li>点“分享到邮件”，在系统菜单里选择“邮件”或其他邮箱应用。</li>
      <li>粘贴自己的地址，确认附件已经带上，再点发送。</li>
      <li>在邮箱里看到这封邮件后，回到这里点“我已确认收到或保存”。</li>
    </ol>
    <p class="group-note">蕾丝手账不会登录你的邮箱，也无法知道邮件有没有送达，所以需要你自己确认。</p>
  </div>
</template>

<style scoped>
.steps {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  margin: 14px 16px 0;
  counter-reset: step;
  color: var(--text);
  font-size: var(--fs-sub);
}

.steps li {
  position: relative;
  padding-left: 28px;
  counter-increment: step;
}

.steps li::before {
  position: absolute;
  top: 2px;
  left: 0;
  display: grid;
  place-items: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-text);
  content: counter(step);
  font-size: var(--fs-caption);
  font-weight: 650;
}
</style>

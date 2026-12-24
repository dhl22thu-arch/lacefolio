<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import TextField from '@/components/fields/TextField.vue'
import { shopLinkMessage } from '@/domain/form'
import { readShopLink } from '@/domain/links'

/**
 * Link to a shop. It also takes a whole sharing message: the address is picked out right away, so
 * that the user sees what will be saved. Everything happens on the device.
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{ error?: string }>()

const choices = computed(() => {
  const link = readShopLink(model.value)
  return link.kind === 'CHOICE'
    ? link.urls.map((url) => ({ url, host: new URL(url).host, rest: url.replace(/^https?:\/\/[^/]+\/?/, '') }))
    : []
})

/** Set when the field is left: nobody wants to be corrected in the middle of typing. */
const left = ref(false)
watch(model, () => (left.value = false))
const message = computed(() => {
  // After a failed save the text may have been replaced since, so it is always checked again.
  const shown = props.error !== undefined || (left.value && choices.value.length === 0)
  return shown ? (shopLinkMessage(model.value) ?? undefined) : undefined
})

/** The address that was picked out of a longer text. */
const extracted = ref<string | null>(null)
/** What became of a longer text. Screen readers say it as well, because the field itself changed. */
const outcome = computed(() => {
  if (choices.value.length > 0) return `找到 ${choices.value.length} 个网址，请选择店家的那一个。`
  return extracted.value !== null && extracted.value === model.value ? '已从粘贴的内容里取出网址。' : ''
})

/** Puts the address in place of the text around it. Returns false when there is none. */
function take(text: string): boolean {
  const link = readShopLink(text)
  if (link.kind === 'CHOICE') model.value = link.urls.join(' ')
  if (link.kind !== 'LINK') return link.kind === 'CHOICE'
  extracted.value = /[^\x21-\x7E]/.test(text.trim()) ? link.url : null
  model.value = link.url
  return true
}

/**
 * Handled before the browser inserts the text: a single-line field drops line breaks, which would
 * join the address with whatever follows in the next line.
 */
function onPaste(event: ClipboardEvent): void {
  const text = event.clipboardData?.getData('text/plain') ?? ''
  // Anything without a complete address is ordinary typing and goes to where the cursor is.
  if (/https?:\/\//i.test(text) && take(text)) event.preventDefault()
}

function onLeave(): void {
  take(model.value)
  left.value = true
}
</script>

<template>
  <TextField
    v-model="model"
    label="店家链接"
    type="url"
    placeholder="官方网站或淘宝店铺链接（选填）"
    stacked
    :error="message"
    :hint="outcome || '可以直接粘贴淘宝的分享内容，会自动取出网址。'"
    @paste="onPaste"
    @focusout="onLeave"
  />
  <p class="sr-only" role="status">{{ outcome }}</p>
  <button v-for="choice in choices" :key="choice.url" type="button" class="row" @click="model = choice.url">
    <AppIcon name="link" :size="20" class="row__icon" />
    <span class="row__main">
      <span class="row__title">{{ choice.host }}</span>
      <span v-if="choice.rest" class="row__hint choice__rest">{{ choice.rest }}</span>
    </span>
    <span class="choice__action">选择</span>
  </button>
</template>

<style scoped>
.choice__action {
  flex: none;
  color: var(--accent-text);
  font-weight: 600;
}

.choice__rest {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

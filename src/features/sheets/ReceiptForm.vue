<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import DateField from '@/components/fields/DateField.vue'
import { isValidLocalDate } from '@/domain/dates'
import { DOMAIN_MESSAGES } from '@/domain/errors'
import { confirmReceipt, moveWishToWardrobe } from '@/domain/item'
import { formatMoney } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import type { Item } from '@/domain/types'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'
import SheetItem from './SheetItem.vue'
import { useItemOperation } from './useItemOperation'

/** Explicit confirmation that a dress arrived. A wish can also go straight into the wardrobe. */
const props = defineProps<{ view: ItemView }>()
const emit = defineEmits<{ done: [] }>()

const ledger = useLedgerStore()
const ui = useUiStore()
const { saving, failure, run } = useItemOperation(() => props.view)

const isWish = props.view.item.lifecycle === 'WISHLIST'
const date = ref(ledger.today)
const error = computed(() => {
  if (date.value === '') return isWish ? undefined : '请选择收货日期'
  if (!isValidLocalDate(date.value)) return DOMAIN_MESSAGES.INVALID_DATE
  return date.value > ledger.today ? DOMAIN_MESSAGES.FUTURE_DATE : undefined
})
const outstandingText = computed(() => {
  const { outstanding, collectible } = props.view.finance
  if (!collectible || outstanding === 0) return null
  return outstanding === null
    ? '还有金额没有确认。收货后，这件裙子仍会留在定尾计划里。'
    : `还有 ${formatMoney(outstanding, props.view.item.currency)} 待付。收货后，这件裙子仍会留在定尾计划里，直到付清。`
})

function change(item: Item): Item {
  return isWish ? moveWishToWardrobe(item, date.value || null) : confirmReceipt(item, date.value)
}

async function save(): Promise<void> {
  if (saving.value || error.value) return
  if (!(await run(change))) return
  ui.toast('已放入我的衣橱', 'success')
  emit('done')
}
</script>

<template>
  <form novalidate @submit.prevent="save">
    <SheetItem :view="view" />
    <p class="explanation">
      {{ isWish ? '已经买到了？放入衣橱后不会创建付款计划，价格可以之后在编辑里补上。' : '确认裙子已经到手，放入我的衣橱。' }}
    </p>
    <div class="list">
      <DateField v-model="date" label="收货日期" :max="ledger.today" :error="error" :clearable="isWish" />
    </div>
    <p v-if="outstandingText" class="notice notice--warning reminder">
      <AppIcon name="coin" :size="20" /><span>{{ outstandingText }}</span>
    </p>
    <p v-if="failure" class="notice notice--danger reminder" role="alert">
      <AppIcon name="alert" :size="20" /><span>{{ failure }}</span>
    </p>
    <button type="submit" class="button button--primary button--block submit" :disabled="saving">
      <AppIcon name="hanger" :size="20" />{{ saving ? '正在保存…' : isWish ? '放入衣橱' : '确认收货' }}
    </button>
  </form>
</template>

<style scoped>
.explanation {
  margin: 0 4px 12px;
  color: var(--text-2);
  font-size: var(--fs-sub);
}

.reminder {
  margin-top: 12px;
}

.submit {
  margin-top: 16px;
}
</style>

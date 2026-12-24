<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import type { IconName } from '@/components/icons'
import MoneyText from '@/components/MoneyText.vue'
import NavBar from '@/components/NavBar.vue'
import ProgressBar from '@/components/ProgressBar.vue'
import StatusPill from '@/components/StatusPill.vue'
import { formatDate, formatTimestamp, timeZoneLabel, weekdayLabel } from '@/domain/dates'
import { LIFECYCLE_LABELS, SALE_TYPE_LABELS, UNKNOWN_AMOUNT, variantText } from '@/domain/labels'
import { safeHttpUrl } from '@/domain/links'
import LedgerHistory from '@/features/item/LedgerHistory.vue'
import PayableList from '@/features/item/PayableList.vue'
import PhotoCarousel from '@/features/item/PhotoCarousel.vue'
import PriceBreakdown from '@/features/item/PriceBreakdown.vue'
import ShopInfo from '@/features/item/ShopInfo.vue'
import { useItemActions } from '@/features/item/useItemActions'
import NextPayment from '@/features/plan/NextPayment.vue'
import { progressText, statusDisplay, useQuickActions } from '@/features/plan/presentation'
import { hasActiveDeadline } from '@/reports/ics'
import { goBack } from '@/router'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{ id: string }>()

const ledger = useLedgerStore()
const ui = useUiStore()
const view = computed(() => ledger.findView(props.id))
const item = computed(() => view.value?.item)
const finance = computed(() => view.value?.finance)

const status = computed(() => (view.value ? statusDisplay(view.value) : null))
const subtitle = computed(() =>
  item.value ? [item.value.brand, variantText(item.value)].filter(Boolean).join(' · ') : '',
)
const quickActionFor = useQuickActions()
const quickAction = computed(() => (view.value ? quickActionFor(view.value) : null))
const actions = useItemActions(() => view.value)

const isWish = computed(() => item.value?.lifecycle === 'WISHLIST')
const homeTab = computed(() => {
  if (isWish.value) return '/wishlist'
  return item.value?.lifecycle === 'OWNED' ? '/wardrobe' : '/'
})
const sourceUrl = computed(() => (item.value?.url ? safeHttpUrl(item.value.url) : null))
const sourceHost = computed(() => (sourceUrl.value ? new URL(sourceUrl.value).host : ''))

const facts = computed(() => {
  const current = item.value
  if (!current) return []
  const day = (date: string | null) => (date ? `${formatDate(date)} ${weekdayLabel(date)}` : '')
  return [
    { label: '尾款截止日', text: current.hasPaymentPlan ? day(current.deadline) || '未设置' : '' },
    { label: '截止时区', text: current.deadline ? timeZoneLabel(current.timeZone) : '' },
    { label: '发售方式', text: current.release.saleType ? SALE_TYPE_LABELS[current.release.saleType] : '' },
    { label: '发售日期', text: day(current.release.releaseDate) },
    { label: '购买渠道', text: current.channel },
    { label: '收货日期', text: day(current.receivedDate) },
    { label: '取消日期', text: current.lifecycle === 'CANCELLED' ? day(current.cancelledDate) : '' },
    { label: '添加时间', text: formatTimestamp(current.createdAt) },
    { label: '最近更新', text: formatTimestamp(current.updatedAt) },
  ].filter((fact) => fact.text !== '')
})

interface RecordAction {
  icon: IconName
  label: string
  run: () => unknown
  danger?: boolean
}
const recordActions = computed<RecordAction[]>(() => {
  const current = view.value
  if (!current) return []
  const { lifecycle, id } = current.item
  const list: (RecordAction | false)[] = [
    lifecycle === 'PLANNED' &&
      current.next.kind !== 'CONFIRM_RECEIPT' && {
        icon: 'box',
        label: '确认收货',
        run: () => ui.openSheet({ kind: 'RECEIPT', itemId: id }),
      },
    hasActiveDeadline(current) && { icon: 'calendar', label: '导出截止日到日历', run: actions.exportDeadline },
    lifecycle !== 'WISHLIST' && { icon: 'copy', label: '再买一件（复制资料）', run: actions.copy },
    lifecycle === 'OWNED' && { icon: 'undo', label: '移出衣橱', run: actions.takeOut },
    lifecycle === 'CANCELLED' && { icon: 'restore', label: '恢复订单', run: actions.restore },
    lifecycle !== 'WISHLIST' &&
      lifecycle !== 'CANCELLED' &&
      current.item.hasPaymentPlan && { icon: 'ban', label: '取消订单', run: actions.cancel, danger: true },
    { icon: 'trash', label: '删除记录', run: actions.remove, danger: true },
  ]
  return list.filter((action): action is RecordAction => action !== false)
})
</script>

<template>
  <div class="page">
    <NavBar title="裙子详情" back="返回" @back="goBack(homeTab)">
      <template #actions>
        <RouterLink v-if="item" :to="`/items/${item.id}/edit`" class="text-button">编辑</RouterLink>
      </template>
    </NavBar>

    <EmptyState v-if="!view || !item || !finance" title="找不到这条记录" text="它可能已经被删除，或者还没有恢复到这台设备。">
      <button type="button" class="button button--block" @click="goBack('/')">返回</button>
    </EmptyState>

    <article v-else>
      <PhotoCarousel :photo-ids="item.photoIds" :name="item.name" />

      <header class="headline">
        <p class="headline__pills">
          <StatusPill v-if="status" :tone="status.tone" :icon="status.icon" :strong="status.strong">{{
            status.text
          }}</StatusPill>
          <StatusPill v-if="item.lifecycle === 'OWNED'" tone="neutral" icon="hanger">{{ LIFECYCLE_LABELS.OWNED }}</StatusPill>
          <StatusPill v-if="isWish" tone="accent" icon="heart">{{ LIFECYCLE_LABELS.WISHLIST }}</StatusPill>
        </p>
        <h2 class="headline__name">{{ item.name }}</h2>
        <p v-if="subtitle" class="muted">{{ subtitle }}</p>
        <ul v-if="item.tags.length > 0" class="headline__tags" aria-label="标签">
          <li v-for="tag in item.tags" :key="tag">#{{ tag }}</li>
        </ul>
      </header>

      <section v-if="isWish" class="card card--padded wish">
        <p class="wish__label">参考价</p>
        <p v-if="item.referencePrice !== null"><MoneyText :amount="item.referencePrice" :currency="item.currency" size="hero" /></p>
        <p v-else class="muted">还没有填写</p>
        <div class="wish__actions">
          <RouterLink :to="`/items/${item.id}/plan`" class="button button--primary button--block">
            <AppIcon name="plan" :size="20" />转为定尾计划
          </RouterLink>
          <button type="button" class="button button--block" @click="ui.openSheet({ kind: 'RECEIPT', itemId: item.id })">
            <AppIcon name="hanger" :size="20" />已经买到，放入衣橱
          </button>
        </div>
      </section>

      <section v-if="finance.collectible" class="card card--padded payment">
        <NextPayment :view="view" />
        <div class="payment__progress">
          <ProgressBar :value="finance.progress" />
          <p>
            <span>{{ progressText(view) }}</span>
            <span>全部待付 <MoneyText :amount="finance.outstanding" :currency="item.currency" /></span>
          </p>
          <p v-if="finance.outstanding === null && finance.outstandingKnown > 0">
            <span>有金额{{ UNKNOWN_AMOUNT }}</span>
            <span>已知待付 <MoneyText :amount="finance.outstandingKnown" :currency="item.currency" /></span>
          </p>
        </div>
        <button v-if="quickAction" type="button" class="button button--primary button--block" @click="quickAction.run">
          <AppIcon :name="quickAction.icon" :size="20" />{{ quickAction.label }}
        </button>
      </section>

      <section v-if="item.lifecycle === 'OWNED' && !item.hasPaymentPlan" class="card card--padded">
        <p class="wish__label">购入价格</p>
        <p v-if="item.price !== null"><MoneyText :amount="item.price" :currency="item.currency" size="hero" /></p>
        <p v-else class="muted">没有记录</p>
      </section>

      <template v-if="item.hasPaymentPlan">
        <section class="section">
          <h3 class="section-title">付款进度</h3>
          <PayableList :view="view" />
          <p class="group-note">
            已付净额 <MoneyText :amount="finance.netPaid" :currency="item.currency" />
            <template v-if="item.lifecycle === 'CANCELLED'">。订单已取消，没有退回的部分仍计入支出。</template>
          </p>
        </section>
        <section class="section">
          <h3 class="section-title">价格明细</h3>
          <PriceBreakdown :view="view" />
        </section>
        <section class="section">
          <h3 class="section-title">付款与退款流水</h3>
          <LedgerHistory :view="view" />
        </section>
      </template>

      <section class="section">
        <h3 class="section-title">资料</h3>
        <div class="list">
          <dl class="facts">
            <div v-for="fact in facts" :key="fact.label">
              <dt>{{ fact.label }}</dt>
              <dd>{{ fact.text }}</dd>
            </div>
          </dl>
          <a v-if="sourceUrl" :href="sourceUrl" target="_blank" rel="noopener noreferrer" class="row">
            <AppIcon name="link" :size="22" class="row__icon" />
            <span class="row__main">
              <span class="row__title">打开来源链接</span>
              <span class="row__hint">{{ sourceHost }}</span>
            </span>
            <AppIcon name="external" :size="18" class="row__chevron" />
          </a>
        </div>
      </section>

      <section class="section">
        <h3 class="section-title">店家与再贩信息</h3>
        <ShopInfo :item="item" />
      </section>

      <section v-if="item.notes" class="section">
        <h3 class="section-title">备注</h3>
        <p class="card card--padded notes">{{ item.notes }}</p>
      </section>

      <section class="section">
        <div class="list">
          <button
            v-for="action in recordActions"
            :key="action.label"
            type="button"
            class="row"
            :class="{ 'row--danger': action.danger }"
            @click="action.run"
          >
            <AppIcon :name="action.icon" :size="22" class="row__icon" />
            <span class="row__main row__title">{{ action.label }}</span>
          </button>
        </div>
      </section>
    </article>
  </div>
</template>

<style scoped>
.headline {
  margin: 16px 4px 18px;
}

.headline__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.headline__name {
  margin-top: 8px;
  font-size: var(--fs-title);
  font-weight: 700;
  line-height: 1.35;
}

.headline__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  margin-top: 6px;
  color: var(--accent-text);
  font-size: var(--fs-sub);
}

.wish__label {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.wish__actions {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  margin-top: 16px;
}

.payment__progress {
  margin: 14px 0 16px;
}

.payment__progress p {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 12px;
  margin-top: 8px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.facts {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 14px 16px;
  font-size: var(--fs-sub);
}

.facts > div {
  display: grid;
  grid-template-columns: 6em minmax(0, 1fr);
  gap: 8px;
}

.facts dt {
  color: var(--text-2);
}

.facts dd {
  font-variant-numeric: tabular-nums;
}

.notes {
  white-space: pre-wrap;
}
</style>

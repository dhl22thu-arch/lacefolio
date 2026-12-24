<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import MoneyText from '@/components/MoneyText.vue'
import PaidOfDue from '@/components/PaidOfDue.vue'
import PhotoImage from '@/components/PhotoImage.vue'
import ProgressBar from '@/components/ProgressBar.vue'
import StatusPill from '@/components/StatusPill.vue'
import { balanceName, LIFECYCLE_LABELS, variantText } from '@/domain/labels'
import type { ItemView } from '@/domain/selectors'
import NextPayment from './NextPayment.vue'
import { progressText, statusDisplay, useQuickActions } from './presentation'

const props = defineProps<{ view: ItemView }>()

const item = computed(() => props.view.item)
const finance = computed(() => props.view.finance)
const status = computed(() => statusDisplay(props.view))
const subtitle = computed(() => [item.value.brand, variantText(item.value)].filter(Boolean).join(' · '))
const quickActionFor = useQuickActions()
const action = computed(() => quickActionFor(props.view))
</script>

<template>
  <article class="plan card">
    <div class="plan__top">
      <PhotoImage class="plan__photo" :photo-id="item.photoIds[0] ?? null" />
      <div class="plan__main">
        <p class="plan__pills">
          <StatusPill v-if="status" :tone="status.tone" :icon="status.icon" :strong="status.strong">{{
            status.text
          }}</StatusPill>
          <StatusPill v-if="item.lifecycle === 'OWNED'" tone="neutral" icon="hanger">{{
            LIFECYCLE_LABELS.OWNED
          }}</StatusPill>
        </p>
        <h3 class="plan__name">
          <RouterLink :to="`/items/${item.id}`" class="plan__link">{{ item.name }}</RouterLink>
        </h3>
        <p v-if="subtitle" class="plan__subtitle">{{ subtitle }}</p>
        <NextPayment class="plan__next" :view="view" />
      </div>
    </div>

    <div class="plan__details">
      <ProgressBar :value="finance.progress" />
      <p class="plan__progress">
        <span>{{ progressText(view) }}</span>
        <span class="plan__outstanding">
          全部待付
          <MoneyText :amount="finance.outstanding" :currency="item.currency" />
        </span>
      </p>
      <dl class="plan__amounts">
        <div>
          <dt>定金（已付 / 应付）</dt>
          <dd><PaidOfDue :paid="finance.deposit.net" :due="finance.deposit.due" :currency="item.currency" /></dd>
        </div>
        <div>
          <dt>{{ balanceName(item) }}（已付 / 应付）</dt>
          <dd><PaidOfDue :paid="finance.balance.net" :due="finance.balance.due" :currency="item.currency" /></dd>
        </div>
        <div>
          <dt>商品总价</dt>
          <dd><MoneyText :amount="finance.price" :currency="item.currency" /></dd>
        </div>
        <div>
          <dt>计划总价</dt>
          <dd><MoneyText :amount="finance.planTotal" :currency="item.currency" /></dd>
        </div>
      </dl>
    </div>

    <button v-if="action" type="button" class="plan__action button button--soft button--block" @click="action.run">
      <AppIcon :name="action.icon" :size="20" />
      {{ action.label }}
    </button>
  </article>
</template>

<style scoped>
.plan {
  position: relative;
  padding: 14px;
}

.plan__top {
  display: flex;
  gap: 14px;
}

.plan__photo {
  flex: none;
  align-self: flex-start;
  width: 112px;
  aspect-ratio: 3 / 4;
  border-radius: var(--radius-photo);
}

.plan__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.plan__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.plan__name {
  display: -webkit-box;
  margin-top: 7px;
  overflow: hidden;
  font-size: var(--fs-headline);
  font-weight: 650;
  line-height: 1.35;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

/* The whole card opens the details; the button below stays separate. */
.plan__link::after {
  position: absolute;
  inset: 0;
  border-radius: var(--radius-card);
  content: '';
}

.plan__link:focus-visible {
  outline: none;
}

.plan__link:focus-visible::after {
  outline: 3px solid var(--accent);
  outline-offset: 2px;
}

.plan__subtitle {
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-2);
  font-size: var(--fs-foot);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan__next {
  margin-top: auto;
  padding-top: 10px;
}

.plan__details {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed var(--stitch);
}

.plan__progress {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 2px 12px;
  margin-top: 8px;
  color: var(--text-2);
  font-size: var(--fs-foot);
  font-variant-numeric: tabular-nums;
}

.plan__outstanding {
  color: var(--text);
}

.plan__outstanding .money {
  font-weight: 650;
}

.plan__amounts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
  margin-top: 10px;
  font-size: var(--fs-foot);
}

.plan__amounts dt {
  color: var(--text-2);
  font-size: var(--fs-caption);
}

.plan__action {
  position: relative;
  z-index: 1;
  margin-top: 14px;
  min-height: 46px;
}
</style>

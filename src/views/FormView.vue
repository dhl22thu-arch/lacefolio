<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import DateField from '@/components/fields/DateField.vue'
import MoneyField from '@/components/fields/MoneyField.vue'
import SelectField from '@/components/fields/SelectField.vue'
import SwitchField from '@/components/fields/SwitchField.vue'
import TextField from '@/components/fields/TextField.vue'
import ImpactTable from '@/components/ImpactTable.vue'
import NavBar from '@/components/NavBar.vue'
import SegmentedControl from '@/components/SegmentedControl.vue'
import { deviceTimeZone, formatTimestamp, timeZoneLabel } from '@/domain/dates'
import { hasPaymentTerms, type DepositChoice, type FormKind } from '@/domain/form'
import { CURRENCY_LABELS, FORM_FIELD_LABELS, RESTOCK_SHORT_LABELS, SALE_TYPE_LABELS } from '@/domain/labels'
import { formatMoney, toDecimalText } from '@/domain/money'
import { distinctBrands, distinctShopNames, distinctTags } from '@/domain/selectors'
import { CURRENCIES, RESTOCK_STATUSES, SALE_TYPES, type SaleType } from '@/domain/types'
import BalancePreview from '@/features/form/BalancePreview.vue'
import FeesField from '@/features/form/FeesField.vue'
import PhotosField from '@/features/form/PhotosField.vue'
import ShopLinkField from '@/features/form/ShopLinkField.vue'
import TagsField from '@/features/form/TagsField.vue'
import { useItemForm, type FormMode } from '@/features/form/useItemForm'
import { goBack } from '@/router'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(
  defineProps<{ mode: FormMode; itemId?: string | null; newKind?: FormKind; copyOf?: string | null }>(),
  { itemId: null, newKind: 'PLAN', copyOf: null },
)

const ledger = useLedgerStore()
const ui = useUiStore()
const state = useItemForm(props)
const { form, kind, base, errors, finance, impact, saving, processing } = state

const title = computed(() => {
  if (props.mode === 'EDIT') return '编辑'
  if (props.mode === 'CONVERT') return '转为定尾计划'
  if (props.copyOf) return '再买一件'
  return { PLAN: '新的定尾计划', WISH: '添加心愿', WARDROBE: '添加到衣橱' }[kind.value]
})
const terms = computed(() => hasPaymentTerms(form.value, kind.value))
const isWish = computed(() => kind.value === 'WISH')
const isOwned = computed(() => kind.value === 'WARDROBE')
const hasHistory = computed(() => base.value.ledger.length > 0)
/** The first deposit can be recorded together with the plan; later payments use their own sheet. */
const offersInitialPayment = computed(() => terms.value && props.mode !== 'EDIT')

/** Secondary details stay folded for new plans and are open when there is something to review. */
const detailsOpen = ref(props.mode === 'EDIT' || props.copyOf !== null)

const currencyOptions = CURRENCIES.map((value) => ({ value, label: CURRENCY_LABELS[value] }))
const depositOptions: { value: DepositChoice; label: string }[] = [
  { value: 'AMOUNT', label: '有定金' },
  { value: 'NONE', label: '无定金' },
  { value: 'UNKNOWN', label: '待确认' },
]
const saleTypeOptions: { value: SaleType | ''; label: string }[] = [
  { value: '', label: '未设置' },
  ...SALE_TYPES.map((value) => ({ value, label: SALE_TYPE_LABELS[value] })),
]
const restockOptions = RESTOCK_STATUSES.map((value) => ({ value, label: RESTOCK_SHORT_LABELS[value] }))
const TIME_ZONES = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Europe/London',
  'Europe/Paris',
  'America/New_York',
  'America/Los_Angeles',
]
const timeZoneOptions = computed(() => {
  const device = deviceTimeZone()
  return [...new Set([device, form.value.timeZone, ...TIME_ZONES])].map((value) => ({
    value,
    label: `${timeZoneLabel(value)}${value === device ? '（本机）' : ''}`,
  }))
})

const brandSuggestions = computed(() => distinctBrands(ledger.views))
const shopNameSuggestions = computed(() => distinctShopNames(ledger.views))
const tagSuggestions = computed(() => distinctTags(ledger.views))

/** Offered while converting a wish; it only fills the field, so the price is still confirmed by saving. */
const referencePrice = computed(() =>
  props.mode === 'CONVERT' && base.value.currency === form.value.currency ? base.value.referencePrice : null,
)
function applyReferencePrice(): void {
  if (referencePrice.value === null) return
  form.value.priceUnknown = false
  form.value.priceText = toDecimalText(referencePrice.value, form.value.currency, true)
}

/** Checking "deposit paid" starts with the agreed amount, which usually is what was paid. */
function toggleDepositPaid(paid: boolean): void {
  form.value.depositPaid = paid
  if (paid && form.value.depositPaidText === '') form.value.depositPaidText = form.value.depositText
}

const formElement = useTemplateRef<HTMLFormElement>('formElement')
const PRIMARY_FIELDS = new Set(['name', 'price', 'deposit', 'deadline', 'depositPaid', 'depositPaidDate', 'referencePrice', 'receivedDate'])

async function submit(): Promise<void> {
  if (await state.save()) {
    ui.toast(props.mode === 'EDIT' ? '已保存修改' : '已保存', 'success')
    goBack(fallback.value)
    return
  }
  const invalid = Object.keys(errors.value)
  if (invalid.length === 0) return
  if (invalid.some((field) => !PRIMARY_FIELDS.has(field))) detailsOpen.value = true
  await nextTick()
  const field = formElement.value?.querySelector<HTMLElement>('[aria-invalid="true"]')
  field?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  field?.focus({ preventScroll: true })
}

const fallback = computed(() => {
  if (props.mode !== 'NEW') return props.itemId ? `/items/${props.itemId}` : '/'
  return { PLAN: '/', WISH: '/wishlist', WARDROBE: '/wardrobe' }[kind.value]
})
onBeforeRouteLeave(() => state.confirmLeave())
</script>

<template>
  <div class="page">
    <NavBar :title="title">
      <template #leading>
        <button type="button" class="text-button" @click="goBack(fallback)">取消</button>
      </template>
      <template #actions>
        <button
          v-if="state.found"
          type="button"
          class="text-button save"
          :disabled="saving || processing > 0"
          @click="submit"
        >
          {{ saving ? '保存中' : '保存' }}
        </button>
      </template>
    </NavBar>

    <EmptyState v-if="!state.found" title="找不到这条记录" text="它可能已经在别处删除。">
      <button type="button" class="button button--block" @click="goBack('/')">返回</button>
    </EmptyState>

    <form v-else ref="formElement" class="form" novalidate @submit.prevent="submit">
      <div v-if="state.restoredDraft.value" class="notice">
        <AppIcon name="pencil" :size="20" />
        <p>
          已恢复 {{ formatTimestamp(state.restoredDraft.value) }} 没有保存的内容。
          <button type="button" class="inline-button" @click="state.discardDraft()">放弃草稿</button>
        </p>
      </div>
      <div v-if="state.conflicts.value" class="notice notice--warning" role="alert">
        <AppIcon name="alert" :size="20" />
        <p>
          这条记录在别处更新过，已合并最新内容，请核对后再保存。<template v-if="state.conflicts.value.length > 0"
            >两边都改过的项目保留了你的输入：{{
              state.conflicts.value.map((field) => FORM_FIELD_LABELS[field]).join('、')
            }}。</template
          >
        </p>
      </div>
      <div v-if="state.deletedElsewhere.value" class="notice notice--warning" role="alert">
        <AppIcon name="alert" :size="20" />
        <p>
          这条记录已在别处删除，你填写的内容还在。
          <button type="button" class="inline-button" @click="state.continueAsNew()">作为新记录保留</button>
        </p>
      </div>

      <div v-if="isWish || isOwned" class="list">
        <PhotosField
          v-model="form.photoIds"
          :previews="state.stagedPreviews.value"
          :processing="processing"
          :error="state.photoError.value"
          @add="state.addPhotos"
        />
      </div>

      <div class="list">
        <TextField
          v-model="form.name"
          label="裙名"
          placeholder="必填"
          :error="errors.name"
          :hint="isWish ? '只填裙名就可以保存。' : undefined"
        />
        <TextField v-if="isWish || isOwned" v-model="form.brand" label="品牌" placeholder="可选" :error="errors.brand" :suggestions="brandSuggestions" />
        <div class="block">
          <p class="block__label">币种</p>
          <SegmentedControl v-model="form.currency" label="币种" :options="currencyOptions" :disabled="hasHistory" />
          <p v-if="hasHistory" class="block__hint">已有付款记录，币种不能再更改。</p>
        </div>
        <template v-if="isWish">
          <MoneyField
            v-model="form.referencePriceText"
            label="参考价"
            :currency="form.currency"
            placeholder="可选"
            :error="errors.referencePrice"
            hint="只作参考，不会产生付款。"
          />
          <SelectField v-model="form.saleType" label="发售方式" :options="saleTypeOptions" />
          <DateField v-model="form.releaseDate" label="发售日期" clearable :error="errors.releaseDate" />
          <TextField v-model="form.url" label="来源链接" type="url" placeholder="可选" :error="errors.url" />
        </template>
        <template v-if="isOwned">
          <MoneyField
            v-if="!terms"
            v-model="form.priceText"
            label="购入价格"
            :currency="form.currency"
            placeholder="可选"
            :error="errors.price"
          />
          <DateField
            v-model="form.receivedDate"
            label="收货日期"
            clearable
            :max="ledger.today"
            :error="errors.receivedDate"
          />
          <SwitchField
            v-model="form.trackPayments"
            label="记录付款计划"
            :hint="hasHistory ? '已有付款流水，不能关闭。' : '还有定金、尾款或费用要付时打开。'"
            :disabled="hasHistory"
          />
        </template>
      </div>

      <template v-if="terms">
        <div class="list">
          <MoneyField
            v-if="!form.priceUnknown"
            v-model="form.priceText"
            label="商品总价"
            :currency="form.currency"
            :error="errors.price"
            hint="填写折扣后的商品价格，不含单独支付的费用。"
          />
          <p v-if="referencePrice !== null" class="reference">
            心愿单参考价 {{ formatMoney(referencePrice, form.currency) }}，请确认实际价格。
            <button type="button" class="inline-button" @click="applyReferencePrice">填入参考价</button>
          </p>
          <SwitchField v-model="form.priceUnknown" label="价格待公布" />
        </div>
        <div class="list">
          <div class="block">
            <p class="block__label">定金</p>
            <SegmentedControl v-model="form.depositChoice" label="定金" :options="depositOptions" />
          </div>
          <MoneyField
            v-if="form.depositChoice === 'AMOUNT'"
            v-model="form.depositText"
            label="约定定金"
            :currency="form.currency"
            :error="errors.deposit"
          />
          <DateField
            v-model="form.deadline"
            label="尾款截止日"
            clearable
            :error="errors.deadline"
            :hint="form.deadline ? `按${timeZoneLabel(form.timeZone)}计算，当天结束前都不算逾期。` : undefined"
          />
          <template v-if="offersInitialPayment && form.depositChoice !== 'NONE'">
            <SwitchField :model-value="form.depositPaid" label="定金已支付" @update:model-value="toggleDepositPaid" />
            <MoneyField
              v-if="form.depositPaid"
              v-model="form.depositPaidText"
              label="实付定金"
              :currency="form.currency"
              :error="errors.depositPaid"
            />
            <DateField
              v-if="form.depositPaid"
              v-model="form.depositPaidDate"
              label="付款日期"
              :max="ledger.today"
              :error="errors.depositPaidDate"
            />
          </template>
        </div>
        <BalancePreview :finance="finance" />
      </template>

      <button
        type="button"
        class="disclosure"
        :aria-expanded="detailsOpen"
        aria-controls="more-details"
        @click="detailsOpen = !detailsOpen"
      >
        <span>更多资料</span>
        <span class="disclosure__hint">{{
          terms ? (kind === 'PLAN' ? '照片、款式、费用、店家、备注' : '款式、费用、店家、备注') : '款式、标签、店家、备注'
        }}</span>
        <AppIcon name="chevronDown" :size="20" class="disclosure__icon" />
      </button>

      <div v-show="detailsOpen" id="more-details" class="form">
        <div v-if="kind === 'PLAN'" class="list">
          <PhotosField
            v-model="form.photoIds"
            :previews="state.stagedPreviews.value"
            :processing="processing"
            :error="state.photoError.value"
            @add="state.addPhotos"
          />
        </div>
        <div class="list">
          <TextField v-if="kind === 'PLAN'" v-model="form.brand" label="品牌" placeholder="可选" :error="errors.brand" :suggestions="brandSuggestions" />
          <TextField v-model="form.style" label="款式" placeholder="可选，例如 JSK" :error="errors.style" />
          <TextField v-model="form.color" label="颜色" placeholder="可选" :error="errors.color" />
          <TextField v-model="form.size" label="尺码" placeholder="可选" :error="errors.size" />
          <TagsField v-model="form.tags" :suggestions="tagSuggestions" />
        </div>
        <section v-if="terms">
          <h2 class="group-title">其他费用</h2>
          <FeesField v-model="form.fees" :currency="form.currency" :errors="errors" :item="base" />
        </section>
        <div class="list">
          <TextField v-model="form.channel" label="购买渠道" placeholder="可选，例如 官网" :error="errors.channel" />
          <template v-if="!isWish">
            <TextField v-model="form.url" label="来源链接" type="url" placeholder="可选" :error="errors.url" />
            <SelectField v-model="form.saleType" label="发售方式" :options="saleTypeOptions" />
            <DateField v-model="form.releaseDate" label="发售日期" clearable :error="errors.releaseDate" hint="只作记录，不会变成付款截止日。" />
          </template>
          <SelectField v-if="terms" v-model="form.timeZone" label="截止时区" :options="timeZoneOptions" hint="按卖家所在地选择，截止日以那里的日期为准。" />
        </div>
        <section>
          <h2 class="group-title">店家与再贩信息</h2>
          <div class="list">
            <TextField
              v-model="form.shopName"
              label="店家名称"
              placeholder="请输入店家或店铺名称（选填）"
              stacked
              :error="errors.shopName"
              :suggestions="shopNameSuggestions"
            />
            <ShopLinkField v-model="form.shopUrl" :error="errors.shopUrl" />
            <div class="block">
              <p class="block__label">再贩计划</p>
              <SegmentedControl v-model="form.restockStatus" label="再贩计划" :options="restockOptions" />
            </div>
          </div>
        </section>
        <div class="list">
          <TextField v-model="form.notes" label="备注" multiline placeholder="例如 工期、客服约定、搭配想法" :error="errors.notes" />
        </div>
      </div>

      <section v-if="impact.length > 0">
        <h2 class="group-title">保存后的变化</h2>
        <ImpactTable :rows="impact" :currency="form.currency" />
      </section>
      <p v-if="state.draftFailed.value" class="notice notice--warning">
        <AppIcon name="alert" :size="20" /><span>草稿暂时无法自动保存，请尽快完成并保存。</span>
      </p>
      <p v-if="state.failure.value" class="notice notice--danger" role="alert">
        <AppIcon name="alert" :size="20" /><span>{{ state.failure.value }}</span>
      </p>
      <button type="submit" class="button button--primary button--block" :disabled="saving || processing > 0">
        {{ processing > 0 ? '正在处理照片…' : saving ? '正在保存…' : '保存' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.save {
  font-weight: 650;
}

.block {
  padding: 11px 16px 13px;
}

.block__label {
  margin-bottom: 7px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.block__hint {
  margin-top: 7px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.reference {
  padding: 10px 16px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.inline-button {
  position: relative;
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
}

/* Extends the touch area without spreading the lines apart. */
.inline-button::after {
  position: absolute;
  inset: -12px -8px;
  content: '';
}

.disclosure {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 50px;
  padding: 8px 16px;
  border-radius: 25px;
  background: var(--neutral-soft);
  font-weight: 600;
  text-align: left;
}

.disclosure__hint {
  flex: 1;
  color: var(--text-2);
  font-size: var(--fs-foot);
  font-weight: 400;
}

.disclosure__icon {
  color: var(--text-2);
  transition: transform 220ms var(--ease);
}

.disclosure[aria-expanded='true'] .disclosure__icon {
  transform: rotate(180deg);
}
</style>

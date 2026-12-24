<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import HeaderActions from '@/components/HeaderActions.vue'
import MoneyText from '@/components/MoneyText.vue'
import NavBar from '@/components/NavBar.vue'
import { formatShortDate } from '@/domain/dates'
import { variantText } from '@/domain/labels'
import { totalsEntries } from '@/domain/selectors'
import GalleryCard from '@/features/gallery/GalleryCard.vue'
import GalleryFilters from '@/features/gallery/GalleryFilters.vue'
import { useGallery } from '@/features/gallery/useGallery'
import { useLedgerStore } from '@/stores/ledger'

const ledger = useLedgerStore()
const { query, brand, tag, brands, tags, results, reset } = useGallery(computed(() => ledger.ownedViews))
const totals = computed(() => totalsEntries(ledger.wardrobe.totals))
</script>

<template>
  <div class="page page--tabbed">
    <NavBar title="我的衣橱" large>
      <template #actions><HeaderActions /></template>
    </NavBar>

    <EmptyState
      v-if="ledger.ownedViews.length === 0"
      title="衣橱还是空的"
      text="收到裙子后，在定尾计划里确认收货就会放进这里。已经拥有的裙子也可以直接添加。"
    >
      <RouterLink to="/new/wardrobe" class="button button--primary button--block">
        <AppIcon name="plus" :size="20" />添加已有的裙子
      </RouterLink>
    </EmptyState>

    <template v-else>
      <section class="overview card" aria-label="衣橱统计">
        <p>
          <span class="overview__label">拥有</span>
          <span class="overview__count">{{ ledger.wardrobe.count }} <small>件</small></span>
        </p>
        <div>
          <span class="overview__label">已知购入花费</span>
          <p v-for="total in totals" :key="total.currency" class="overview__total">
            <MoneyText :amount="total.amount" :currency="total.currency" size="large" />
          </p>
          <p v-if="totals.length === 0" class="overview__total muted">尚未记录</p>
          <p v-if="ledger.wardrobe.unknownCount > 0" class="overview__label">
            另有 {{ ledger.wardrobe.unknownCount }} 件价格未记录
          </p>
        </div>
      </section>
      <GalleryFilters v-model:query="query" v-model:brand="brand" v-model:tag="tag" :brands="brands" :tags="tags" />
      <p class="count">{{ results.length }} 件</p>
      <div v-if="results.length > 0" class="gallery">
        <GalleryCard v-for="view in results" :key="view.item.id" :view="view">
          <template v-if="variantText(view.item) || view.item.receivedDate">
            <span v-if="variantText(view.item)" class="gallery__line">{{ variantText(view.item) }}</span>
            <span v-if="view.item.receivedDate" class="gallery__line"
              >{{ formatShortDate(view.item.receivedDate, ledger.today) }}收到</span
            >
          </template>
        </GalleryCard>
      </div>
      <EmptyState v-else compact title="没有符合条件的裙子" text="换个关键词，或者清除筛选条件再看看。">
        <button type="button" class="button button--block" @click="reset">清除全部条件</button>
      </EmptyState>
    </template>
  </div>
</template>

<style scoped>
.overview {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 24px;
  margin-bottom: 14px;
  padding: 14px 18px;
}

.overview__label {
  display: block;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.overview__count {
  font-family: var(--font-number);
  font-size: 1.875rem;
  font-weight: 650;
  line-height: 1.2;
}

.overview__count small {
  font-family: var(--font);
  font-size: var(--fs-sub);
  font-weight: 500;
}

.overview__total {
  margin-top: 2px;
}

.count {
  margin: 12px 4px 10px;
  color: var(--text-2);
  font-size: var(--fs-foot);
}

.gallery {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 14px;
}

.gallery__line {
  display: block;
}
</style>

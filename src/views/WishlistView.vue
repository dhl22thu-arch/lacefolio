<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import EmptyState from '@/components/EmptyState.vue'
import HeaderActions from '@/components/HeaderActions.vue'
import MoneyText from '@/components/MoneyText.vue'
import NavBar from '@/components/NavBar.vue'
import { formatShortDate } from '@/domain/dates'
import GalleryCard from '@/features/gallery/GalleryCard.vue'
import GalleryFilters from '@/features/gallery/GalleryFilters.vue'
import RestockFilter from '@/features/gallery/RestockFilter.vue'
import { useGallery } from '@/features/gallery/useGallery'
import { useLedgerStore } from '@/stores/ledger'

const ledger = useLedgerStore()
const { query, brand, tag, restock, brands, tags, results, reset } = useGallery(computed(() => ledger.wishViews))
</script>

<template>
  <div class="page page--tabbed">
    <NavBar title="心愿单" large>
      <template #actions><HeaderActions /></template>
    </NavBar>

    <EmptyState
      v-if="ledger.wishViews.length === 0"
      title="还没有心愿"
      text="看到喜欢的裙子，只填一个名字就能先记下来。决定购买时可以直接转成定尾计划。"
    >
      <RouterLink to="/new/wish" class="button button--primary button--block">
        <AppIcon name="plus" :size="20" />添加心愿
      </RouterLink>
    </EmptyState>

    <template v-else>
      <GalleryFilters v-model:query="query" v-model:brand="brand" v-model:tag="tag" :brands="brands" :tags="tags" />
      <div class="summary">
        <p class="count">{{ results.length }} 件</p>
        <RestockFilter v-model="restock" />
      </div>
      <div v-if="results.length > 0" class="gallery">
        <GalleryCard v-for="view in results" :key="view.item.id" :view="view">
          <template v-if="view.item.referencePrice !== null || view.item.release.releaseDate">
            <span v-if="view.item.referencePrice !== null" class="gallery__line"
              >参考价 <MoneyText :amount="view.item.referencePrice" :currency="view.item.currency"
            /></span>
            <span v-if="view.item.release.releaseDate" class="gallery__line"
              >{{ formatShortDate(view.item.release.releaseDate, ledger.today) }}发售</span
            >
          </template>
        </GalleryCard>
      </div>
      <EmptyState v-else compact title="没有符合条件的心愿" text="换个关键词，或者清除筛选条件再看看。">
        <button type="button" class="button button--block" @click="reset">清除全部条件</button>
      </EmptyState>
    </template>
  </div>
</template>

<style scoped>
.summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 0 14px 4px;
}

.count {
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

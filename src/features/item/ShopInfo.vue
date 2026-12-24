<script setup lang="ts">
import { computed } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import RestockPill from '@/components/RestockPill.vue'
import { SHOP_LINK_LABELS } from '@/domain/labels'
import { shopDestination, toShopUrl } from '@/domain/links'
import type { Item } from '@/domain/types'
import { useUiStore } from '@/stores/ui'

/** Where a dress is sold and whether it will be sold again. */
const props = defineProps<{ item: Item }>()
const ui = useUiStore()

/** Checked once more before it becomes a link, whatever may be stored. */
const link = computed(() => {
  const url = props.item.shopUrl === null ? null : toShopUrl(props.item.shopUrl)
  if (url === null) return null
  const destination = shopDestination(url)
  // The label already names the large platforms; for any other website the user should see which one.
  return { url, label: SHOP_LINK_LABELS[destination], host: destination === 'WEBSITE' ? new URL(url).host : '' }
})
</script>

<template>
  <dl class="list">
    <div v-if="item.shopName" class="shop">
      <dt>店家名称</dt>
      <dd>{{ item.shopName }}</dd>
    </div>
    <div v-if="link" class="shop">
      <dt>店家链接</dt>
      <dd class="shop__link">
        <a :href="link.url" target="_blank" rel="noopener noreferrer" class="shop__open">
          <span class="shop__label">{{ link.label }}<AppIcon name="external" :size="16" /></span>
          <span v-if="link.host" class="shop__host">{{ link.host }}</span>
        </a>
        <button type="button" class="icon-button shop__copy" aria-label="复制店家链接" @click="ui.copy(link.url, '已复制店家链接')">
          <AppIcon name="copy" :size="20" />
        </button>
      </dd>
    </div>
    <div class="shop">
      <dt>再贩计划</dt>
      <dd><RestockPill :status="item.restockStatus" /></dd>
    </div>
  </dl>
</template>

<style scoped>
.shop {
  display: grid;
  grid-template-columns: 6em minmax(0, 1fr);
  gap: 8px;
  align-items: center;
  min-height: 48px;
  padding: 8px 16px;
  font-size: var(--fs-sub);
}

.shop dt {
  color: var(--text-2);
}

.shop__link {
  display: flex;
  align-items: center;
  gap: 8px;
}

.shop__open {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  min-width: 0;
  min-height: var(--touch);
}

.shop__open:active {
  opacity: 0.6;
}

.shop__label {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--accent-text);
  font-weight: 600;
}

.shop__host {
  color: var(--text-2);
  font-size: var(--fs-foot);
}

/* The icon lines up with the edge of the list; its touch area extends into the padding. */
.shop__copy {
  margin-right: -12px;
  color: var(--accent-text);
}
</style>

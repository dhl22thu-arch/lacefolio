<script setup lang="ts">
import ChipGroup from '@/components/ChipGroup.vue'
import SearchField from '@/components/SearchField.vue'

const query = defineModel<string>('query', { required: true })
const brand = defineModel<string | null>('brand', { required: true })
const tag = defineModel<string | null>('tag', { required: true })
defineProps<{ brands: string[]; tags: string[] }>()

const toOptions = (values: string[], prefix = '') => values.map((value) => ({ value, label: `${prefix}${value}` }))
</script>

<template>
  <div class="filters">
    <SearchField v-model="query" placeholder="搜索裙名、品牌、店家、标签" />
    <ChipGroup v-if="brands.length > 0" v-model="brand" label="按品牌筛选" :options="toOptions(brands)" clearable scroll />
    <ChipGroup v-if="tags.length > 0" v-model="tag" label="按标签筛选" :options="toOptions(tags, '#')" clearable scroll />
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
</style>

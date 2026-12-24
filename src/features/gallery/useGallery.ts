import { computed, ref, type ComputedRef } from 'vue'
import { distinctBrands, distinctTags, filterGallery, type GalleryFilter, type ItemView } from '@/domain/selectors'
import type { RestockStatus } from '@/domain/types'

/** Search and filters, shared by the wishlist and the wardrobe. They all apply at the same time. */
export function useGallery(views: ComputedRef<ItemView[]>) {
  const query = ref('')
  const brand = ref<string | null>(null)
  const tag = ref<string | null>(null)
  /** Only offered in the wishlist. */
  const restock = ref<RestockStatus | null>(null)

  const brands = computed(() => distinctBrands(views.value))
  const tags = computed(() => distinctTags(views.value))
  const filter = computed<GalleryFilter>(() => ({
    query: query.value,
    // A choice can outlive its last record; it must not hide everything else then.
    brand: brand.value !== null && brands.value.includes(brand.value) ? brand.value : null,
    tag: tag.value !== null && tags.value.includes(tag.value) ? tag.value : null,
    restock: restock.value,
  }))
  const results = computed(() => filterGallery(views.value, filter.value))

  function reset(): void {
    query.value = ''
    brand.value = null
    tag.value = null
    restock.value = null
  }
  return { query, brand, tag, restock, brands, tags, results, reset }
}

<script setup lang="ts">
import type { Currency, Minor } from '@/domain/types'
import MoneyText from './MoneyText.vue'

/** "paid / due" for one payable. */
defineProps<{ paid: Minor; due: Minor | null; currency: Currency }>()
</script>

<template>
  <span class="pair">
    <span><span class="sr-only">已付</span><MoneyText :amount="paid" :currency="currency" /></span>
    <span class="pair__due"
      ><span aria-hidden="true">/ </span><span class="sr-only">应付</span><MoneyText :amount="due" :currency="currency"
    /></span>
  </span>
</template>

<style scoped>
.pair {
  display: inline-flex;
  flex-wrap: wrap;
  column-gap: 4px;
}

.pair__due {
  color: var(--text-2);
}
</style>

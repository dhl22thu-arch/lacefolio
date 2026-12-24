<script setup lang="ts">
import { computed } from 'vue'
import { CURRENCY_LABELS, UNKNOWN_AMOUNT } from '@/domain/labels'
import { moneyParts, toDecimalText } from '@/domain/money'
import type { Currency, Minor } from '@/domain/types'

/**
 * Displays an amount completely, never shortened. The large sizes shrink for long amounts and
 * the text may only break before the currency symbol.
 */
const props = withDefaults(
  defineProps<{ amount: Minor | null; currency: Currency; size?: 'inherit' | 'large' | 'hero' }>(),
  { size: 'inherit' },
)

const parts = computed(() => (props.amount === null ? null : moneyParts(props.amount, props.currency)))
const length = computed(() => {
  const value = parts.value
  return value === null ? 0 : `${value.sign}${value.symbol}${value.integer}${value.fraction}`.length
})
const density = computed(() => (length.value > 16 ? 'dense' : length.value > 12 ? 'tight' : 'normal'))
const spoken = computed(() =>
  props.amount === null ? UNKNOWN_AMOUNT : `${CURRENCY_LABELS[props.currency]} ${toDecimalText(props.amount, props.currency)}`,
)
</script>

<template>
  <span class="money" :class="[`money--${size}`, `money--${density}`]">
    <span class="sr-only">{{ spoken }}</span>
    <span v-if="parts" aria-hidden="true"
      ><span class="money__symbol">{{ parts.sign }}{{ parts.symbol }}</span
      >{{ parts.integer }}<span class="money__fraction">{{ parts.fraction }}</span></span
    >
    <span v-else class="money__unknown" aria-hidden="true">{{ UNKNOWN_AMOUNT }}</span>
  </span>
</template>

<style scoped>
.money {
  position: relative;
  display: inline-block;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.money--large,
.money--hero {
  font-family: var(--font-number);
  font-weight: 650;
  letter-spacing: -0.01em;
  line-height: 1.15;
}

.money--large {
  font-size: 1.3125rem;
}

.money--hero {
  font-size: 1.875rem;
}

.money--large.money--tight {
  font-size: 1.0625rem;
}

.money--hero.money--tight {
  font-size: 1.5rem;
}

.money--large.money--dense {
  font-size: 0.875rem;
}

.money--hero.money--dense {
  font-size: 1.1875rem;
}

.money--large .money__symbol,
.money--hero .money__symbol {
  margin-right: 0.08em;
  font-size: 0.68em;
  font-weight: 600;
}

.money--large .money__fraction,
.money--hero .money__fraction {
  font-size: 0.68em;
  font-weight: 600;
}

.money--hero .money__unknown {
  font-family: var(--font);
  font-size: 1.375rem;
}

.money--large .money__unknown {
  font-family: var(--font);
  font-size: var(--fs-headline);
}
</style>

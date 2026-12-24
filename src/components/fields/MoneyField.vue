<script setup lang="ts">
import { computed, useId } from 'vue'
import { currencySymbol, fractionDigits } from '@/domain/money'
import type { Currency } from '@/domain/types'
import FieldRow from './FieldRow.vue'

/** Text input for an amount. Parsing happens in the domain layer, so typing is never rewritten. */
const model = defineModel<string>({ required: true })
const props = withDefaults(
  defineProps<{
    label: string
    currency: Currency
    error?: string
    hint?: string
    placeholder?: string
    disabled?: boolean
    /** Large amount for the payment sheets. */
    hero?: boolean
  }>(),
  // Not "0.00": an amount that is missing must never look like zero.
  { placeholder: '填写金额' },
)

const id = useId()
const wholeOnly = computed(() => fractionDigits(props.currency) === 0)
</script>

<template>
  <FieldRow :id="id" :label="label" :error="error" :hint="hint" :stacked="hero">
    <span class="amount" :class="{ 'amount--hero': hero }">
      <span class="amount__symbol" aria-hidden="true">{{ currencySymbol(currency) }}</span>
      <input
        :id="id"
        v-model="model"
        class="amount__input"
        type="text"
        :inputmode="wholeOnly ? 'numeric' : 'decimal'"
        :placeholder="placeholder"
        :disabled="disabled"
        autocomplete="off"
        enterkeyhint="done"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error || hint ? `${id}-note` : undefined"
        @keydown.enter.prevent="($event.target as HTMLElement).blur()"
      />
    </span>
  </FieldRow>
</template>

<style scoped>
.amount {
  display: flex;
  flex: 1;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  font-variant-numeric: tabular-nums;
}

.amount__symbol {
  flex: none;
  color: var(--text-2);
}

.amount__input {
  flex: 1;
  width: 100%;
  min-width: 0;
  min-height: var(--touch);
  padding: 0;
  border: 0;
  background: none;
  appearance: none;
}

.amount:focus-within {
  box-shadow: 0 2px 0 -0.5px var(--accent);
}

.amount__input:focus-visible {
  outline: none;
}

.amount__input:disabled {
  opacity: 0.5;
}

.amount--hero {
  font-family: var(--font-number);
}

.amount--hero .amount__symbol {
  font-size: 1.25rem;
  font-weight: 600;
}

.amount--hero .amount__input {
  min-height: 50px;
  font-size: 2rem;
  font-weight: 650;
  letter-spacing: -0.01em;
}
</style>

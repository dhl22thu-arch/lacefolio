<script setup lang="ts" generic="Value extends string">
/** Row of filter chips. With `clearable`, tapping the active chip removes the choice again. */
const model = defineModel<Value | null>({ required: true })
const props = defineProps<{
  label: string
  options: { value: Value; label: string }[]
  clearable?: boolean
  /** One scrolling line instead of wrapping, for bars above a list. */
  scroll?: boolean
}>()

function choose(value: Value): void {
  model.value = props.clearable && model.value === value ? null : value
}
</script>

<template>
  <div class="chips" :class="{ 'chips--scroll': scroll }" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      class="chip"
      :aria-pressed="model === option.value"
      @click="choose(option.value)"
    >
      <span class="chip__label">{{ option.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.chips--scroll {
  flex-wrap: nowrap;
  margin: 0 calc(-1 * var(--page-gutter));
  padding: 4px var(--page-gutter);
  overflow-x: auto;
  scrollbar-width: none;
}

.chips--scroll::-webkit-scrollbar {
  display: none;
}

.chips--scroll .chip {
  flex: none;
  max-width: 70vw;
}

/* Only the label may be cut off: the touch area of the chip extends beyond its edges. */
.chips--scroll .chip__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

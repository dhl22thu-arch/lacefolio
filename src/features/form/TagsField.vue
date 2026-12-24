<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import AppIcon from '@/components/AppIcon.vue'
import FieldRow from '@/components/fields/FieldRow.vue'
import { normalizeTags } from '@/domain/form'

const tags = defineModel<string[]>({ required: true })
const props = defineProps<{ suggestions: string[] }>()

const id = useId()
const text = ref('')
const unused = computed(() => props.suggestions.filter((tag) => !tags.value.includes(tag)).slice(0, 12))

function add(value: string): void {
  if (value.trim() !== '') tags.value = normalizeTags([...tags.value, value])
}

function commit(): void {
  add(text.value)
  text.value = ''
}

function remove(tag: string): void {
  tags.value = tags.value.filter((entry) => entry !== tag)
}
</script>

<template>
  <div>
    <FieldRow :id="id" label="标签">
      <input
        :id="id"
        v-model="text"
        class="input"
        type="text"
        placeholder="输入后按完成，例如 碎花"
        autocomplete="off"
        enterkeyhint="done"
        @keydown.enter.prevent="commit"
        @blur="commit"
      />
    </FieldRow>
    <div v-if="tags.length > 0 || unused.length > 0" class="tags">
      <ul v-if="tags.length > 0" class="chips" aria-label="已添加的标签">
        <li v-for="tag in tags" :key="tag">
          <button type="button" class="chip" aria-pressed="true" :aria-label="`移除标签 ${tag}`" @click="remove(tag)">
            #{{ tag }}<AppIcon name="close" :size="14" />
          </button>
        </li>
      </ul>
      <div v-if="unused.length > 0" class="chips" role="group" aria-label="用过的标签">
        <button v-for="tag in unused" :key="tag" type="button" class="chip" :aria-label="`添加标签 ${tag}`" @click="add(tag)">
          <AppIcon name="plus" :size="14" />{{ tag }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.input {
  width: 100%;
  min-height: var(--touch);
  padding: 0;
  border: 0;
  background: none;
  appearance: none;
}

.input:focus-visible {
  outline: none;
  box-shadow: 0 2px 0 -0.5px var(--accent);
}

.tags {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  padding: 4px 16px 14px;
}
</style>

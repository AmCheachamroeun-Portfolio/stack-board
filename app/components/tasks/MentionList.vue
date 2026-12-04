<script setup lang="ts">
import { t } from '#shared/utils/i18n'

const props = defineProps<{
  items: { id: string; label: string }[]
  command: (item: { id: string; label: string }) => void
}>()
const index = ref(0)
watch(
  () => props.items,
  () => {
    index.value = 0
  },
)
const pick = (at: number) => {
  const item = props.items[at]
  if (item) props.command(item)
}

defineExpose({
  onKeyDown(event: KeyboardEvent) {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (step) index.value = (index.value + step + props.items.length) % Math.max(props.items.length, 1)
    else if (event.key === 'Enter' || event.key === 'Tab') pick(index.value)
    else return false
    event.preventDefault()
    return true
  },
})
</script>

<template>
  <div class="glass-float w-56 rounded-lg p-1 text-[0.8125rem]" role="listbox" :aria-label="t('Mention someone')">
    <button
      v-for="(item, at) in items"
      :key="item.id"
      type="button"
      role="option"
      :aria-selected="at === index"
      class="flex h-7 w-full items-center rounded-sm px-2 text-left aria-selected:bg-active"
      @mousedown.prevent="pick(at)"
      @mousemove="index = at"
    >
      {{ item.label }}
    </button>
    <p v-if="!items.length" class="px-2 py-1 text-xs text-subtle">{{ t('No one with access matches.') }}</p>
  </div>
</template>

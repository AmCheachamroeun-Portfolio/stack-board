<script setup lang="ts">
import { splitMessage } from '#shared/utils/i18n'

/**
 * A sentence with markup inside it. Each `{name}` is filled by the slot of that name, so a translation can put
 * the parts in its own order.
 */
const props = defineProps<{ source: string }>()
const parts = computed(() => splitMessage(props.source))
</script>

<template>
  <template v-for="(part, index) in parts" :key="index">
    <slot v-if="part.slot" :name="part.slot" />
    <template v-else>{{ part.text }}</template>
  </template>
</template>

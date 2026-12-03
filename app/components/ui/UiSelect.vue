<script setup lang="ts">
import { ChevronDown } from '@lucide/vue'

defineOptions({ inheritAttrs: false })
// `class` sizes and places the control; `selectClass` restyles the visible box.
const props = defineProps<{ selectClass?: string }>()
const model = defineModel<string | number | null>()
const attrs = useAttrs()
</script>

<template>
  <span :class="cn('relative inline-flex min-w-0', attrs.class as string)">
    <select
      v-model="model"
      v-bind="{ ...attrs, class: undefined }"
      :class="
        cn(
          'h-8 w-full appearance-none truncate rounded-md border border-border-strong bg-surface pr-7 pl-2.5 text-[0.8125rem] outline-none focus:border-ring focus:ring-3 focus:ring-primary-soft disabled:opacity-60 max-sm:text-base',
          props.selectClass,
        )
      "
    >
      <slot />
    </select>
    <ChevronDown
      class="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-subtle"
      aria-hidden="true"
    />
  </span>
</template>

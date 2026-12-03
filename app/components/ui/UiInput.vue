<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const model = defineModel<string | number | null>()
const input = ref<HTMLInputElement>()
defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <input
    ref="input"
    v-model="model"
    v-bind="{ ...attrs, class: undefined }"
    :class="
      cn(
        'h-8 w-full min-w-0 rounded-md border border-border-strong bg-surface px-2.5 text-[0.8125rem] outline-none transition-shadow placeholder:text-subtle focus:border-ring focus:ring-3 focus:ring-primary-soft disabled:opacity-60 aria-invalid:border-destructive max-sm:text-base',
        attrs.class as string,
      )
    "
  />
</template>

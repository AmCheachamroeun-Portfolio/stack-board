<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()
const model = defineModel<string>()
</script>

<template>
  <textarea
    v-model="model"
    rows="3"
    v-bind="{ ...attrs, class: undefined }"
    :class="
      cn(
        'w-full rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-[0.8125rem] outline-none placeholder:text-subtle focus:border-ring focus:ring-3 focus:ring-primary-soft aria-invalid:border-destructive max-sm:text-base',
        attrs.class as string,
      )
    "
  />
</template>

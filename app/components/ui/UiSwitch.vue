<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'

defineProps<{ label: string; disabled?: boolean }>()
const model = defineModel<boolean>()
</script>

<template>
  <SwitchRoot
    v-model="model"
    :aria-label="label"
    :disabled="disabled"
    class="relative h-5 w-8.5 shrink-0 cursor-pointer rounded-full bg-active shadow-[inset_0_0_0_1px_var(--border-strong)] transition-colors data-[state=checked]:bg-primary disabled:opacity-50"
  >
    <SwitchThumb
      class="block size-4 translate-x-0.5 rounded-full bg-white shadow-raised transition-transform data-[state=checked]:translate-x-4"
    />
  </SwitchRoot>
</template>

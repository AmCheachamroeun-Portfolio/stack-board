<script setup lang="ts">
import { Check, Minus } from '@lucide/vue'
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui'

defineProps<{ label: string; disabled?: boolean }>()
const model = defineModel<boolean | 'indeterminate'>()
</script>

<template>
  <CheckboxRoot
    v-model="model"
    :aria-label="label"
    :disabled="disabled"
    class="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-border-strong bg-surface data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=indeterminate]:border-primary data-[state=indeterminate]:bg-primary disabled:opacity-50"
  >
    <CheckboxIndicator class="text-primary-foreground">
      <Minus v-if="model === 'indeterminate'" class="size-3" :stroke-width="3" />
      <Check v-else class="size-3" :stroke-width="3" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>

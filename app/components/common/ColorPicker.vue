<script setup lang="ts">
import { Check } from '@lucide/vue'
import { COLORS } from '#shared/constants'
import { t } from '#shared/utils/i18n'

const model = defineModel<string>({ required: true })
</script>

<template>
  <div class="flex flex-wrap gap-1.5" role="radiogroup" :aria-label="t('Colour')">
    <button
      v-for="color in COLORS"
      :key="color"
      type="button"
      role="radio"
      :aria-checked="model === color"
      :aria-label="color"
      class="flex size-6 items-center justify-center rounded-full"
      :style="{ background: colorVar(color) }"
      @click="model = color"
    >
      <Check v-if="model === color" class="size-3.5 text-white" :stroke-width="3" />
    </button>
  </div>
</template>

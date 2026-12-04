<script setup lang="ts">
import { ENTITY_ICONS } from '#shared/constants'
import { t } from '#shared/utils/i18n'

defineProps<{ color: string }>()
const model = defineModel<string>({ required: true })
</script>

<template>
  <div class="flex flex-wrap gap-1" role="radiogroup" :aria-label="t('Icon')">
    <button
      v-for="icon in ENTITY_ICONS"
      :key="icon"
      type="button"
      role="radio"
      :aria-checked="model === icon"
      :aria-label="icon"
      class="rounded-md p-1 hover:bg-hover aria-checked:bg-active aria-checked:shadow-[0_0_0_1px_var(--border-strong)]"
      @click="model = icon"
    >
      <EntityIcon :icon="icon" :color="color" :size="22" />
    </button>
  </div>
</template>

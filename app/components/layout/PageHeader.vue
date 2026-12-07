<script setup lang="ts">
import { Menu } from '@lucide/vue'
import { t } from '#shared/utils/i18n'

const ui = useUiStore()
</script>

<template>
  <header class="glass relative z-(--z-header) border-b border-(--glass-border)">
    <div class="flex h-12 items-center gap-2 px-3 sm:px-4">
      <UiButton
        variant="ghost"
        size="icon"
        class="md:hidden"
        :aria-label="t('Open navigation')"
        @click="ui.mobileNav = true"
        ><Menu
      /></UiButton>
      <div class="flex min-w-0 flex-1 items-center gap-1.5"><slot /></div>
      <div class="flex items-center gap-1.5">
        <TimerIndicator variant="compact" class="md:hidden" /><slot name="actions" />
      </div>
    </div>
    <slot name="toolbar" />
  </header>
</template>

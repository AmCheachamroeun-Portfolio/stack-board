<script setup lang="ts">
import { ContextMenuContent, ContextMenuPortal, ContextMenuRoot, ContextMenuTrigger } from 'reka-ui'
import type { MenuItem } from '~/utils/menu'

defineProps<{ items: MenuItem[] }>()
</script>

<template>
  <ContextMenuRoot>
    <ContextMenuTrigger as-child><slot /></ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent class="anim-pop glass-float z-(--z-popover) min-w-48 rounded-lg p-1 text-[0.8125rem]">
        <MenuEntries :items="items" context />
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>

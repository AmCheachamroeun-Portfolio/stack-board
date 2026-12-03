<script setup lang="ts">
import { DropdownMenuContent, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import type { MenuItem } from '~/utils/menu'

defineProps<{ items: MenuItem[]; align?: 'start' | 'center' | 'end'; keepOpen?: boolean; disabled?: boolean }>()
defineEmits<{ open: [value: boolean] }>()
</script>

<template>
  <DropdownMenuRoot @update:open="$emit('open', $event)">
    <DropdownMenuTrigger as-child :disabled="disabled"><slot /></DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :align="align ?? 'start'"
        :side-offset="4"
        class="anim-pop glass-float z-(--z-popover) max-h-(--reka-dropdown-menu-content-available-height) min-w-44 max-w-72 overflow-y-auto rounded-lg p-1 text-[0.8125rem]"
      >
        <MenuEntries :items="items" :keep-open="keepOpen" />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

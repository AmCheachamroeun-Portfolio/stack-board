<script setup lang="ts">
import { X } from '@lucide/vue'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { t } from '#shared/utils/i18n'

defineProps<{ title: string; description?: string; wide?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="anim-overlay fixed inset-0 z-(--z-modal) bg-(--overlay)" />
      <DialogContent
        class="anim-pop glass-float fixed inset-x-3 top-[10dvh] z-(--z-modal) mx-auto flex max-h-[80dvh] flex-col rounded-xl"
        :class="wide ? 'max-w-2xl' : 'max-w-md'"
        v-bind="description ? {} : { 'aria-describedby': undefined }"
      >
        <header class="flex items-start gap-3 px-4 pt-4 pb-2">
          <div class="min-w-0 flex-1">
            <DialogTitle class="text-sm font-semibold">{{ title }}</DialogTitle>
            <DialogDescription v-if="description" class="mt-0.5 text-xs text-muted">{{
              description
            }}</DialogDescription>
          </div>
          <DialogClose as-child
            ><UiButton variant="ghost" size="icon-sm" :aria-label="t('Close')"><X /></UiButton
          ></DialogClose>
        </header>
        <div class="min-h-0 overflow-y-auto px-4 pb-4"><slot /></div>
        <footer v-if="$slots.footer" class="flex flex-wrap justify-end gap-2 border-t px-4 py-3">
          <slot name="footer" />
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

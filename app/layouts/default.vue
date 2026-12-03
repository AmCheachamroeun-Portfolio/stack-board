<script setup lang="ts">
import { useWorkspace } from '~/features/workspaces/queries'
import { useNotificationStream } from '~/features/notifications/queries'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

const ui = useUiStore()
const route = useRoute()
const { context } = useWorkspace()
useNotificationStream()
useShortcuts()

watch(
  () => route.fullPath,
  () => {
    ui.mobileNav = false
  },
)
// First visit: finish setting up the personal workspace.
watch(
  () => context.data.value?.profile,
  (profile) => {
    if (profile && !profile.onboarded_at && route.path !== '/onboarding') void navigateTo('/onboarding')
  },
  { immediate: true },
)
</script>

<template>
  <div class="flex h-full overflow-hidden">
    <a
      href="#main"
      class="sr-only z-(--z-popover) rounded-md bg-elevated px-3 py-2 shadow-float focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >Skip to content</a
    >
    <AppSidebar class="hidden md:flex" />
    <DialogRoot v-model:open="ui.mobileNav">
      <DialogPortal>
        <DialogOverlay class="anim-overlay fixed inset-0 z-(--z-overlay) bg-(--overlay) md:hidden" />
        <DialogContent
          class="anim-pop fixed inset-y-0 left-0 z-(--z-overlay) flex md:hidden"
          :aria-describedby="undefined"
        >
          <DialogTitle class="sr-only">Navigation</DialogTitle>
          <AppSidebar mobile />
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <main id="main" class="flex min-w-0 flex-1 flex-col" tabindex="-1">
      <ErrorState v-if="context.error.value" :error="context.error.value" @retry="context.refetch()" />
      <slot v-else />
    </main>
    <CommandPalette />
    <ProjectCreateDialog />
    <WorkspaceCreateDialog />
  </div>
</template>

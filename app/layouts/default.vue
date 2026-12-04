<script setup lang="ts">
import { useQueryClient } from '@tanstack/vue-query'
import { queryKeys } from '~/features/queryKeys'
import { t } from '#shared/utils/i18n'
import { useWorkspace } from '~/features/workspaces/queries'
import { useNotificationStream } from '~/features/notifications/queries'
import { useReminderDelivery } from '~/features/reminders/queries'
import { useTimeSync } from '~/features/time/queries'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

const ui = useUiStore()
const route = useRoute()
const { context } = useWorkspace()
const client = useQueryClient()
watch(
  () => context.data.value?.workspaces,
  (current, previous) => {
    if (!current || !previous) return
    const access = new Map(current.map((workspace) => [workspace.id, workspace]))
    const tightened = previous.some((workspace) => {
      const next = access.get(workspace.id)
      return !next || next.role !== workspace.role || next.archived_at !== workspace.archived_at
    })
    if (tightened) {
      void client.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== queryKeys.context.all[0],
      })
    }
  },
)
useNotificationStream()
useTimeSync()
useReminderDelivery()
useShortcuts()
// Overlays are downloaded the first time they are wanted, then stay mounted so they can animate out.
const paletteUsed = useOnceTrue(() => ui.palette)
const newProjectUsed = useOnceTrue(() => ui.newProject)
const newWorkspaceUsed = useOnceTrue(() => ui.newWorkspace)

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
  <div
    class="flex h-full overflow-hidden pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]"
  >
    <a
      href="#main"
      class="sr-only z-(--z-popover) rounded-md bg-elevated px-3 py-2 shadow-float focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >{{ t('Skip to content') }}</a
    >
    <AppSidebar class="hidden md:flex" />
    <DialogRoot v-model:open="ui.mobileNav">
      <DialogPortal>
        <DialogOverlay class="anim-overlay fixed inset-0 z-(--z-overlay) bg-(--overlay) md:hidden" />
        <DialogContent
          class="anim-pop fixed inset-y-0 left-0 z-(--z-overlay) flex bg-(--glass-solid) pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] md:hidden"
          :aria-describedby="undefined"
        >
          <DialogTitle class="sr-only">{{ t('Navigation') }}</DialogTitle>
          <AppSidebar mobile />
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
    <main id="main" class="flex min-w-0 flex-1 flex-col" tabindex="-1">
      <AccountRecovery
        v-if="context.error.value && !context.data.value"
        :error="context.error.value"
        :retrying="context.isFetching.value"
        class="m-auto"
        @retry="context.refetch()"
      />
      <slot v-else />
    </main>
    <LazyCommandPalette v-if="paletteUsed" />
    <LazyProjectCreateDialog v-if="newProjectUsed" />
    <LazyWorkspaceCreateDialog v-if="newWorkspaceUsed" />
  </div>
</template>

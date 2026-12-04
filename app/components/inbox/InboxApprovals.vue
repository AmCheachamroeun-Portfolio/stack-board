<script setup lang="ts">
import { Stamp } from '@lucide/vue'
import type { ApprovalListItem } from '#shared/types/approvals'
import { APPROVAL_STATUS } from '#shared/utils/approvals'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useMyApprovals } from '~/features/approvals/queries'
import { useWorkspace } from '~/features/workspaces/queries'

/** What waits for the person's answer, and what became of their own requests. */
const { id } = useWorkspace()
const query = useMyApprovals(id)
const toDecide = computed(() => query.data.value?.to_decide ?? [])
const requested = computed(() => query.data.value?.requested ?? [])
const link = (item: ApprovalListItem) => `/p/${item.project_id}/board?task=${item.task_id}`
</script>

<template>
  <section
    v-if="toDecide.length || requested.length"
    :aria-label="t('Approvals')"
    class="rounded-xl bg-surface text-xs shadow-card"
  >
    <template v-if="toDecide.length">
      <h2 class="flex items-center gap-1.5 px-3 pt-2.5 font-semibold">
        <Stamp class="size-3.5 text-warning" aria-hidden="true" />{{ t('Waiting for your approval') }}
      </h2>
      <ul class="divide-y">
        <li v-for="item in toDecide" :key="item.id">
          <NuxtLink :to="link(item)" class="flex flex-wrap gap-x-2 px-3 py-2 hover:bg-hover">
            <span class="text-subtle tabular-nums">{{ taskKey(item.project_key, item.number) }}</span>
            <span class="min-w-0 flex-1 basis-40 truncate">{{ item.title }}</span>
            <span class="text-subtle">{{ item.project_name }}</span>
          </NuxtLink>
        </li>
      </ul>
    </template>
    <details v-if="requested.length" class="border-t first:border-t-0">
      <summary class="cursor-pointer px-3 py-2 font-medium">
        {{ t('Your requests') }} ({{ requested.length }})
      </summary>
      <ul class="divide-y border-t">
        <li v-for="item in requested" :key="item.id">
          <NuxtLink :to="link(item)" class="flex flex-wrap gap-x-2 px-3 py-2 hover:bg-hover">
            <span class="text-subtle tabular-nums">{{ taskKey(item.project_key, item.number) }}</span>
            <span class="min-w-0 flex-1 basis-40 truncate">{{ item.title }}</span>
            <span
              :class="
                item.status === 'approved'
                  ? 'text-success'
                  : item.status === 'rejected'
                    ? 'text-destructive'
                    : 'text-muted'
              "
              >{{ t(APPROVAL_STATUS[item.status]) }}</span
            >
          </NuxtLink>
        </li>
      </ul>
    </details>
  </section>
</template>

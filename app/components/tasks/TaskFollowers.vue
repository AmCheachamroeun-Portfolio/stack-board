<script setup lang="ts">
import { Eye, EyeOff } from '@lucide/vue'
import type { TaskDetail } from '#shared/types/models'
import { useProjectContext } from '~/features/projects/context'
import { useFollowTask } from '~/features/tasks/followers'

const props = defineProps<{ task: TaskDetail }>()
const { projectId, board } = useProjectContext()
const userId = useUserId()
const follow = useFollowTask(
  projectId,
  computed(() => props.task.id),
)
const followers = computed(() => props.task.followers ?? [])
const following = computed(() => followers.value.includes(userId.value!))
const names = computed(() =>
  followers.value
    .map((id) => board.value.members.find((m) => m.user_id === id)?.full_name)
    .filter(Boolean)
    .join(', '),
)
</script>

<template>
  <div class="flex min-w-0 items-center gap-2">
    <span v-if="followers.length" class="flex" :title="names">
      <AvatarStack :ids="followers" :members="board.members" :max="5" :size="22" aria-hidden="true" />
      <span class="sr-only">{{ names }}</span>
    </span>
    <span v-else class="text-subtle">Nobody yet</span>
    <UiButton
      variant="ghost"
      size="sm"
      :title="following ? 'Stop being told about this task' : 'Be told about changes to this task'"
      @click="follow.mutate({ taskId: task.id, follow: !following })"
      ><component :is="following ? EyeOff : Eye" />{{ following ? 'Unfollow' : 'Follow' }}</UiButton
    >
  </div>
</template>

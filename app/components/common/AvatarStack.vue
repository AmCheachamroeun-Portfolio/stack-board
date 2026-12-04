<script setup lang="ts">
import type { Member } from '#shared/types/models'
import { t } from '#shared/utils/i18n'

const props = withDefaults(
  defineProps<{ ids: string[]; members: Member[]; max?: number; size?: number; online?: string[] }>(),
  { max: 3, size: 20, online: () => [] },
)
const people = computed(() =>
  props.ids.map((id) => props.members.find((m) => m.user_id === id)).filter((m): m is Member => !!m),
)
</script>

<template>
  <div v-if="people.length" class="flex items-center">
    <span
      v-for="person in people.slice(0, max)"
      :key="person.user_id"
      class="relative -ml-1 rounded-full ring-2 ring-surface first:ml-0"
    >
      <UserAvatar :name="person.full_name" :path="person.avatar_path" :size="size" />
      <span
        v-if="online.includes(person.user_id)"
        class="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-primary ring-2 ring-surface"
        ><span class="sr-only">{{ t('online') }}</span></span
      >
    </span>
    <span v-if="people.length > max" class="ml-1 text-[0.6875rem] font-medium text-muted"
      >+{{ people.length - max }}</span
    >
  </div>
</template>

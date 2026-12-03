<script setup lang="ts">
import { LogOut, RotateCw, TriangleAlert } from '@lucide/vue'

/** Shown when the signed-in account cannot be loaded. There is always a way forward and a way out. */
defineProps<{ error: unknown; retrying?: boolean }>()
defineEmits<{ retry: [] }>()
const signOut = useSignOut()
</script>

<template>
  <EmptyState
    :icon="TriangleAlert"
    title="Your account could not be loaded"
    :description="toMessage(error)"
    role="alert"
  >
    <div class="flex flex-wrap justify-center gap-2">
      <UiButton variant="primary" :loading="retrying" @click="$emit('retry')"><RotateCw />Try again</UiButton>
      <UiButton @click="signOut"><LogOut />Sign out</UiButton>
    </div>
  </EmptyState>
</template>

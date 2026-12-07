<script setup lang="ts">
import { LogOut, RotateCw, TriangleAlert } from '@lucide/vue'
import { t } from '#shared/utils/i18n'

/** Shown when the signed-in account cannot be loaded. There is always a way forward and a way out. */
defineProps<{ error: unknown; retrying?: boolean }>()
defineEmits<{ retry: [] }>()
const signOut = useSignOut()
</script>

<template>
  <EmptyState
    :icon="TriangleAlert"
    :title="t('Your account could not be loaded')"
    :description="toMessage(error)"
    role="alert"
  >
    <div class="flex flex-wrap justify-center gap-2">
      <UiButton variant="primary" :loading="retrying" @click="$emit('retry')"
        ><RotateCw />{{ t('Try again') }}</UiButton
      >
      <UiButton @click="signOut"><LogOut />{{ t('Sign out') }}</UiButton>
    </div>
  </EmptyState>
</template>

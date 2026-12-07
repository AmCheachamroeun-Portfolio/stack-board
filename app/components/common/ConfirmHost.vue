<script setup lang="ts">
import { t } from '#shared/utils/i18n'

const { state, answer } = useConfirm()
const typed = ref('')
const current = shallowRef(state.value)
watch(state, (value) => {
  if (value) {
    current.value = value
    typed.value = ''
  }
})
const open = computed({
  get: () => !!state.value,
  set: (value) => {
    if (!value) answer(false)
  },
})
const blocked = computed(() => !!current.value?.requireText && typed.value.trim() !== current.value.requireText)
</script>

<template>
  <UiDialog v-model:open="open" :title="current?.title ?? ''" :description="current?.description">
    <UiField
      v-if="current?.requireText"
      v-slot="{ id }"
      :label="t('Type “{text}” to confirm', { text: current.requireText })"
    >
      <UiInput :id="id" v-model="typed" autocomplete="off" />
    </UiField>
    <template #footer>
      <UiButton variant="ghost" @click="answer(false)">{{ t('Cancel') }}</UiButton>
      <UiButton :variant="current?.destructive ? 'destructive' : 'primary'" :disabled="blocked" @click="answer(true)">
        {{ current?.confirmLabel ?? t('Confirm') }}
      </UiButton>
    </template>
  </UiDialog>
</template>

<script setup lang="ts">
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
    <UiField v-if="current?.requireText" v-slot="{ id }" :label="`Type “${current.requireText}” to confirm`">
      <UiInput :id="id" v-model="typed" autocomplete="off" />
    </UiField>
    <template #footer>
      <UiButton variant="ghost" @click="answer(false)">Cancel</UiButton>
      <UiButton :variant="current?.destructive ? 'destructive' : 'primary'" :disabled="blocked" @click="answer(true)">
        {{ current?.confirmLabel ?? 'Confirm' }}
      </UiButton>
    </template>
  </UiDialog>
</template>

<script setup lang="ts">
import { t } from '#shared/utils/i18n'

useHead({ title: () => t('Workload') })
const route = useRoute()
const project = computed(() => (typeof route.query.project === 'string' ? route.query.project : null))
const choose = (id: string | null) => void navigateTo({ query: id ? { project: id } : {} }, { replace: true })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader
      ><h1 class="font-semibold">{{ t('Workload') }}</h1></PageHeader
    >
    <WorkloadView :project="project" @update:project="choose" />
  </div>
</template>

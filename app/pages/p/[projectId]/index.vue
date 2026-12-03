<script setup lang="ts">
const route = useRoute()
const { defaultView } = usePrefs()
await navigateTo(
  { path: `/p/${String(route.params.projectId)}/${defaultView.value}`, query: route.query },
  { replace: true },
)
</script>

<template><div /></template>

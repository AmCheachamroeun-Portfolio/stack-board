<script setup lang="ts">
import { TooltipProvider } from 'reka-ui'
import { Toaster } from 'vue-sonner'
import 'vue-sonner/style.css'

const colorMode = useColorMode()
const { density } = usePrefs()
useHead({ htmlAttrs: { 'data-density': () => density.value } })
useHead({ titleTemplate: (title) => (title ? `${title} · StackBoard` : 'StackBoard') })
</script>

<template>
  <TooltipProvider :delay-duration="350">
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--primary)" :height="2" />
    <NuxtLayout><NuxtPage /></NuxtLayout>
    <ConfirmHost />
    <Toaster :theme="colorMode.value === 'dark' ? 'dark' : 'light'" position="bottom-right" close-button />
  </TooltipProvider>
</template>

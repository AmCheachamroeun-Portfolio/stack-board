<script setup lang="ts">
import { TooltipProvider } from 'reka-ui'
import { Toaster } from 'vue-sonner'
import 'vue-sonner/style.css'
import { currentLocale } from '#shared/utils/i18n'

const colorMode = useColorMode()
const { density } = usePrefs()
useAccountLocale()
// The tree below is keyed by language, so text prepared during setup is prepared again after a switch.
const locale = computed(currentLocale)
useHead({ htmlAttrs: { 'data-density': () => density.value, lang: () => locale.value } })
useHead({ titleTemplate: (title) => (title ? `${title} · StackBoard` : 'StackBoard') })
</script>

<template>
  <TooltipProvider :key="locale" :delay-duration="350">
    <NuxtRouteAnnouncer />
    <NuxtLoadingIndicator color="var(--primary)" :height="2" />
    <NuxtLayout><NuxtPage /></NuxtLayout>
    <ConfirmHost />
    <Toaster :theme="colorMode.value === 'dark' ? 'dark' : 'light'" position="bottom-right" close-button />
  </TooltipProvider>
</template>

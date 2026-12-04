<script setup lang="ts">
import { LOCALE_NAMES, LOCALES, t } from '#shared/utils/i18n'
import { useLocale } from '~/composables/useLocale'

const { locale, change } = useLocale()
</script>

<template>
  <main class="flex min-h-full items-center justify-center overflow-y-auto px-4 py-10">
    <div class="w-full max-w-sm">
      <NuxtLink to="/login" class="mb-6 flex justify-center" :aria-label="t('StackBoard sign in')"
        ><StackLogo :size="34" wordmark
      /></NuxtLink>
      <div class="glass rounded-xl border border-(--glass-border) p-6 shadow-float"><slot /></div>
      <div class="mt-4 flex justify-center gap-1" role="group" :aria-label="t('Language')">
        <button
          v-for="code in LOCALES"
          :key="code"
          type="button"
          :lang="code"
          class="min-h-8 rounded-md px-3 text-xs font-medium text-muted hover:text-foreground aria-pressed:bg-active aria-pressed:text-foreground"
          :aria-pressed="locale === code"
          @click="change(code)"
        >
          {{ LOCALE_NAMES[code] }}
        </button>
      </div>
    </div>
  </main>
</template>

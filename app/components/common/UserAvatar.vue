<script setup lang="ts">
const props = withDefaults(defineProps<{ name?: string | null; path?: string | null; size?: number }>(), {
  name: '',
  path: null,
  size: 22,
})
const url = usePublicImage(() => props.path)
const failed = ref(false)
watch(url, () => {
  failed.value = false
})
const initials = computed(() =>
  (props.name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join(''),
)
const hue = computed(
  () =>
    ['viridian', 'sky', 'violet', 'pink', 'orange', 'amber'][
      [...(props.name || '')].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 6
    ],
)
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      fontSize: `${size * 0.4}px`,
      background: `color-mix(in srgb, ${colorVar(hue)} 20%, var(--surface))`,
      color: `color-mix(in srgb, ${colorVar(hue)} 62%, var(--foreground))`,
    }"
    :title="name ?? undefined"
  >
    <img
      v-if="url && !failed"
      :src="url"
      :alt="name ?? ''"
      :width="size"
      :height="size"
      loading="lazy"
      class="size-full object-cover"
      @error="failed = true"
    />
    <span v-else aria-hidden="true">{{ initials }}</span>
    <span v-if="!url || failed" class="sr-only">{{ name }}</span>
  </span>
</template>

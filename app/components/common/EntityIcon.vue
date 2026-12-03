<script setup lang="ts">
import {
  BookOpen,
  Briefcase,
  Code,
  FlaskConical,
  Globe,
  Layers,
  Lock,
  Megaphone,
  PenTool,
  Rocket,
  Smartphone,
  Users,
} from '@lucide/vue'

const props = withDefaults(defineProps<{ icon?: string; color?: string; size?: number; logoPath?: string | null }>(), {
  icon: 'layers',
  color: 'viridian',
  size: 22,
  logoPath: null,
})
const icons = {
  layers: Layers,
  rocket: Rocket,
  smartphone: Smartphone,
  globe: Globe,
  code: Code,
  'pen-tool': PenTool,
  megaphone: Megaphone,
  'book-open': BookOpen,
  briefcase: Briefcase,
  flask: FlaskConical,
  users: Users,
  lock: Lock,
}
const component = computed(() => icons[props.icon as keyof typeof icons] ?? Layers)
const logo = usePublicImage(() => props.logoPath)
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[28%]"
    aria-hidden="true"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      background: `color-mix(in srgb, ${colorVar(color)} 17%, transparent)`,
      color: colorVar(color),
    }"
  >
    <img v-if="logo" :src="logo" alt="" class="size-full object-cover" />
    <component :is="component" v-else :size="Math.round(size * 0.6)" :stroke-width="2" />
  </span>
</template>

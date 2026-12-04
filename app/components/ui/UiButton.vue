<script lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { cva, type VariantProps } from 'class-variance-authority'
import { Primitive } from 'reka-ui'

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-[background-color,color,box-shadow,transform] duration-100 active:scale-[0.975] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-primary-foreground shadow-card hover:bg-primary-hover',
        secondary: 'bg-surface text-foreground shadow-card hover:bg-elevated hover:shadow-raised',
        ghost: 'text-muted hover:bg-hover hover:text-foreground',
        destructive: 'bg-destructive text-white shadow-card hover:opacity-90 dark:text-[#2a0b08]',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-7 px-2.5 text-xs',
        md: 'h-8 px-3',
        lg: 'h-9 px-4',
        // On touch screens the icon buttons answer to a larger area than they draw, without moving the layout.
        icon: 'relative size-8 pointer-coarse:after:absolute pointer-coarse:after:-inset-1',
        'icon-sm': 'relative size-6 pointer-coarse:after:absolute pointer-coarse:after:-inset-1.5',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)
export type ButtonVariants = VariantProps<typeof buttonVariants>
</script>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    variant?: ButtonVariants['variant']
    size?: ButtonVariants['size']
    loading?: boolean
    as?: string
    asChild?: boolean
    type?: 'button' | 'submit'
    disabled?: boolean
    class?: string
  }>(),
  { as: 'button', type: 'button', variant: 'secondary', size: 'md', class: '' },
)
</script>

<template>
  <Primitive
    :as="props.as"
    :as-child="props.asChild"
    :type="props.as === 'button' && !props.asChild ? props.type : undefined"
    :disabled="props.disabled || props.loading || undefined"
    :aria-busy="props.loading || undefined"
    :class="cn(buttonVariants({ variant: props.variant, size: props.size }), props.class)"
  >
    <LoaderCircle v-if="props.loading" class="animate-spin" aria-hidden="true" />
    <slot />
  </Primitive>
</template>

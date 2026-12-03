import type { Component } from 'vue'

export interface MenuItem {
  label?: string
  icon?: Component
  /** Colour dot shown instead of an icon. */
  color?: string
  hint?: string
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  separator?: boolean
  heading?: boolean
  children?: MenuItem[]
  onSelect?: () => void
}

export type ThemeChoice = 'light' | 'dark' | 'system'

export function useTheme() {
  const colorMode = useColorMode()
  function setTheme(value: ThemeChoice) {
    const root = document.documentElement
    root.classList.add('theme-switching')
    colorMode.preference = value
    window.setTimeout(() => root.classList.remove('theme-switching'), 220)
  }
  return {
    preference: computed(() => colorMode.preference as ThemeChoice),
    resolved: computed(() => colorMode.value),
    setTheme,
  }
}

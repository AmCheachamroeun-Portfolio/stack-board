import { useEventListener } from '@vueuse/core'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export function useShortcuts() {
  const ui = useUiStore()
  const route = useRoute()
  let leader = 0

  useEventListener('keydown', (event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      ui.palette = !ui.palette
      return
    }
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      isTyping(event.target) ||
      document.querySelector('[role="dialog"]')
    )
      return
    const key = event.key.toLowerCase()
    if (Date.now() - leader < 900) {
      const destination = (
        { h: '/', m: '/my-tasks', i: '/inbox', p: '/projects', r: '/roadmap', w: '/weekly' } as Record<string, string>
      )[key]
      leader = 0
      if (destination) {
        event.preventDefault()
        void navigateTo(destination)
      }
      return
    }
    if (key === 'g') leader = Date.now()
    else if (key === '/') {
      event.preventDefault()
      ui.palette = true
    } else if (key === '[') ui.sidebarCollapsed = !ui.sidebarCollapsed
    else if (key === 'c' && route.params.projectId) {
      event.preventDefault()
      ui.composer = {}
    }
  })
}

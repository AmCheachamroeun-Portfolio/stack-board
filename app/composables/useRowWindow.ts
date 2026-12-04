import { useElementSize, useEventListener } from '@vueuse/core'
import type { ShallowRef } from 'vue'

/** Below this many rows everything is drawn: windowing would cost more than it saves. */
const FEW = 150
/** The window moves in steps of this many pixels, so scrolling does not redraw on every pixel. */
const STEP = 360

/**
 * Which rows of a tall, absolutely positioned list are worth drawing: the ones near the visible part
 * of the scroller, plus any that `keep` asks for (a focused or dragged row must not leave the page).
 * Rows keep their order, so the tab order matches the full list.
 */
export function useRowWindow<Row extends { top: number }>(
  scroller: Readonly<ShallowRef<HTMLElement | null>>,
  rows: () => Row[],
  keep: (row: Row) => boolean,
) {
  const scrollTop = ref(0)
  const { height } = useElementSize(scroller)
  const read = () => (scrollTop.value = scroller.value?.scrollTop ?? 0)
  useEventListener(scroller, 'scroll', read, { passive: true })
  watch(scroller, read, { flush: 'post' })

  const from = computed(() => (Math.floor(scrollTop.value / STEP) - 1) * STEP)
  const to = computed(() => from.value + (height.value || window.innerHeight) + 3 * STEP)

  return computed(() => {
    const all = rows()
    if (all.length <= FEW) return all
    return all.filter((row) => (row.top >= from.value && row.top <= to.value) || keep(row))
  })
}

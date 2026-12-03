/** Turns true the first time the source is truthy and stays true. Used to mount lazy overlays on first use. */
export function useOnceTrue(source: () => unknown) {
  const used = ref(false)
  watch(
    source,
    (value) => {
      if (value) used.value = true
    },
    { immediate: true },
  )
  return used
}

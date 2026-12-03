/** Public URL for objects in the avatars bucket. */
export function usePublicImage(path: () => string | null | undefined) {
  const client = useDb()
  return computed(() => {
    const value = path()
    return value ? client.storage.from('avatars').getPublicUrl(value).data.publicUrl : null
  })
}

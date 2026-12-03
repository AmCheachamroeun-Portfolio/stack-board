interface ConfirmOptions {
  title: string
  description: string
  confirmLabel?: string
  destructive?: boolean
  /** When set, the user must type this text to proceed. */
  requireText?: string
}

export function useConfirm() {
  const state = useState<(ConfirmOptions & { resolve: (value: boolean) => void }) | null>('confirm', () => null)
  const confirm = (options: ConfirmOptions) =>
    new Promise<boolean>((resolve) => {
      state.value?.resolve(false)
      state.value = { ...options, resolve }
    })
  const answer = (value: boolean) => {
    state.value?.resolve(value)
    state.value = null
  }
  return { state, confirm, answer }
}

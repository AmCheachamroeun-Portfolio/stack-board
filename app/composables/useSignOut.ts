/** True while the person is deliberately signing out, so it is not reported as an expired session. */
export const useLeaving = () => useState('leaving', () => false)

export function useSignOut() {
  const db = useDb()
  const leaving = useLeaving()
  return async () => {
    leaving.value = true
    await db.auth.signOut()
    // A full reload drops every cache and subscription belonging to the account.
    window.location.assign('/login')
  }
}

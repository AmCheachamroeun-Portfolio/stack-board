export function useSignOut() {
  const db = useDb()
  return async () => {
    await db.auth.signOut()
    // A full reload drops every cache and subscription belonging to the account.
    window.location.assign('/login')
  }
}

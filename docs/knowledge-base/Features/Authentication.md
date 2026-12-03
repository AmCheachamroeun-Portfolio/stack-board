# Authentication

Email and password with confirmation and reset, Google sign-in, optional GitHub sign-in. The sign-in page shows only
the providers Supabase reports as enabled.

- A trigger creates profile, preferences and a personal workspace at sign-up.
- Missing pieces are repaired by `ensure_account()`; if that fails there is **Try again** and **Sign out**.
- An ended session returns you to sign-in and back afterwards.
- Account deletion goes through a server route.

Status: email flows tested against a stand-in; Google tested by the owner before this round; confirmation and reset
emails, GitHub and production redirects need manual testing.

Related: [Sign-in](../../ARCHITECTURE.md#sign-in) · [Addresses](../../DEPLOYMENT.md#sign-in-addresses) ·
[[Features/Workspaces|Workspaces]]

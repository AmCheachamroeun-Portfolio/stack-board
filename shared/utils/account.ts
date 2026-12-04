import { msg } from './i18n'
import type { AppContext } from '#shared/types/models'

/** get_context() exactly as the database returns it: any part can be missing on a half-created account. */
export type RawContext = Omit<AppContext, 'profile'> & { profile: AppContext['profile'] | null }

export const needsRepair = (context: RawContext) =>
  !context.profile || !context.preferences || !context.notification_preferences || !context.workspaces.length

/** The app cannot work without a profile and at least one workspace. Preferences have safe defaults. */
export const isUsable = (context: RawContext): context is AppContext =>
  !!context.profile && context.workspaces.length > 0

export class AccountSetupError extends Error {
  readonly code = 'ACCOUNT_SETUP'
  constructor() {
    super(msg('We could not finish setting up your account. Try again, or sign out and sign back in.'))
    this.name = 'AccountSetupError'
  }
}

interface RepairResult {
  error: { code?: string } | null
}

/** Loads the signed-in context, repairing an incomplete account once before giving up. */
export async function resolveContext(
  load: () => Promise<RawContext>,
  repair: () => PromiseLike<RepairResult>,
): Promise<AppContext> {
  let context = await load()
  if (needsRepair(context)) {
    const { error } = await repair()
    // PGRST202 means the repair function has not been installed yet: carry on with whatever is usable.
    if (!error) context = await load()
    else if (error.code !== 'PGRST202') throw error
  }
  if (!isUsable(context)) throw new AccountSetupError()
  return context
}

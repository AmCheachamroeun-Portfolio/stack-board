import { describe, expect, it, vi } from 'vitest'
import { AccountSetupError, resolveContext, type RawContext } from '#shared/utils/account'
import { isPublicPath, safeRedirect, sessionEndedPath } from '#shared/utils/redirect'

const complete = {
  profile: { id: 'u', full_name: 'Maya' },
  preferences: {},
  notification_preferences: {},
  workspaces: [{ id: 'w' }],
} as unknown as RawContext
const broken = { profile: null, preferences: null, notification_preferences: null, workspaces: [] } as RawContext

const repaired = () => vi.fn().mockResolvedValue({ error: null })

describe('resolveContext', () => {
  it('does not repair a complete account', async () => {
    const repair = repaired()
    await expect(resolveContext(async () => complete, repair)).resolves.toBe(complete)
    expect(repair).not.toHaveBeenCalled()
  })

  it('repairs a missing profile once and reloads', async () => {
    const load = vi.fn().mockResolvedValueOnce(broken).mockResolvedValueOnce(complete)
    const repair = repaired()
    await expect(resolveContext(load, repair)).resolves.toBe(complete)
    expect(repair).toHaveBeenCalledOnce()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('fails with a recoverable error instead of returning a null profile', async () => {
    await expect(resolveContext(async () => broken, repaired())).rejects.toBeInstanceOf(AccountSetupError)
  })

  it('keeps working before the repair migration is applied, when the account is usable', async () => {
    const partial = { ...complete, preferences: null } as RawContext
    const missing = vi.fn().mockResolvedValue({ error: { code: 'PGRST202' } })
    await expect(resolveContext(async () => partial, missing)).resolves.toBe(partial)
    await expect(resolveContext(async () => broken, missing)).rejects.toBeInstanceOf(AccountSetupError)
  })

  it('surfaces other repair failures', async () => {
    const denied = vi.fn().mockResolvedValue({ error: { code: '42501' } })
    await expect(resolveContext(async () => broken, denied)).rejects.toMatchObject({ code: '42501' })
  })
})

describe('session end redirect', () => {
  it('knows which pages need no session', () => {
    expect(['/login', '/register', '/invite/abc'].every(isPublicPath)).toBe(true)
    expect(['/', '/p/1/board', '/onboarding', '/settings/account'].some(isPublicPath)).toBe(false)
  })

  it('returns people to where they were, and only within the app', () => {
    expect(sessionEndedPath('/p/1/board?task=2')).toBe('/login?reason=session&next=%2Fp%2F1%2Fboard%3Ftask%3D2')
    expect(safeRedirect('//evil.example')).toBe('/')
  })
})

/** Which optional integrations this deployment has. Reveals availability only, never values. */
export default defineEventHandler((event) => ({ email: emailConfigured(event), accountDeletion: hasSecretKey(event) }))

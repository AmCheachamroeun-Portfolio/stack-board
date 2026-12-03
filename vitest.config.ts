import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const path = (value: string) => fileURLToPath(new URL(value, import.meta.url))

/** Fast tests for plain TypeScript: no Nuxt runtime, no browser, no network. */
export default defineConfig({
  resolve: { alias: { '#shared': path('./shared'), '~~': path('.'), '~': path('./app') } },
  test: { environment: 'node', include: ['tests/unit/**/*.test.ts'] },
})

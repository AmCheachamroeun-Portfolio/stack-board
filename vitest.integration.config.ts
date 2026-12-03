import { defineConfig } from 'vitest/config'

/** Boots the real application and calls its HTTP endpoints. Builds first, so it is slower than unit tests. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 240_000,
    fileParallelism: false,
  },
})

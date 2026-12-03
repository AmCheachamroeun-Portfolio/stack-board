// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  { ignores: ['shared/types/database.types.ts', 'playwright-report/**', 'test-results/**'] },
  {
    rules: {
      // Prettier owns layout, including how void elements are closed.
      'vue/html-self-closing': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
)

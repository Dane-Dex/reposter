import { defineConfig } from 'vitest/config'

// Kept separate from vite.config.ts on purpose: that one is rooted in web/,
// while the unit tests cover the server code in src/.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
})

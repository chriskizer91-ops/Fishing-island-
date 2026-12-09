import { defineConfig } from 'vitest/config';

// Only this repo's own checks: helpers' working copies under .claude/ hold copies of the same files.
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], exclude: ['**/node_modules/**', '.claude/**', 'dist/**'] },
});

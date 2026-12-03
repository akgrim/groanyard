import { defineConfig } from 'vite';

// Relative base so the built game works from any folder or free static host.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 }
} as any);

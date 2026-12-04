import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Version shown on the splash: package version + short commit hash, filled in at build time.
const pkgVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;
let commit = (process.env.GITHUB_SHA || '').slice(0, 7);
try { commit = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || commit; } catch { /* no git */ }
const APP_VERSION = commit ? `${pkgVersion}+${commit}` : pkgVersion;

// Relative base so the built game works from any folder or free static host.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  build: { outDir: 'dist', chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 }
} as any);

import { defineConfig, devices } from '@playwright/test';

/**
 * Opt-in navigation/scroll timing harness (`UX-PERF-10`). Not part of the E2E gate: it measures,
 * it does not assert. `PERF_DIST` picks the build to serve (default `dist`), so two builds can be
 * compared on the same machine: `PERF_DIST=dist-base npx playwright test -c tests/perf/...`.
 */
const env =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const distDir = env.PERF_DIST ?? 'dist';
const port = Number(env.PERF_PORT ?? 4180);

export default defineConfig({
  testDir: '.',
  testMatch: /nav-perf\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command: `npx vite preview --outDir ${distDir} --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    // Serve from the repo root: the command otherwise runs in this folder.
    cwd: '../..',
    reuseExistingServer: false,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 7'], hasTouch: true },
    },
  ],
});

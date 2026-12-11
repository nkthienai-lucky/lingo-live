import { defineConfig, devices } from '@playwright/test';

const nodeEnv =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const isCi = Boolean(nodeEnv.CI);
const chromiumExecutablePath = nodeEnv.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  retries: isCi ? 1 : 0,
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !isCi,
    timeout: 60_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
          ...(chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}),
        },
      },
    },
    {
      name: 'webkit',
      // WebKit on the CI runner is 3-4x slower than Chromium (the long flow tests need > 30 s there while
      // they take 7-10 s on Chromium), so give it a larger per-test budget instead of flaking.
      timeout: 60_000,
      use: {
        ...devices['Desktop Safari'],
      },
    },
    // UX v2 mobile viewports (`UX-XC-51`): only `ux-v2-*` specs (and the opt-in `ux-v15-*` visual
    // snapshots) run here so the legacy suites keep their desktop contract. `mobile-webkit` is
    // configured for CI; it cannot run on every dev box.
    {
      name: 'mobile-chromium',
      testMatch: /ux-v(2|15)-.*\.spec\.ts/,
      use: {
        ...devices['Pixel 7'],
        hasTouch: true,
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
          ...(chromiumExecutablePath ? { executablePath: chromiumExecutablePath } : {}),
        },
      },
    },
    {
      name: 'mobile-webkit',
      timeout: 60_000,
      testMatch: /ux-v(2|15)-.*\.spec\.ts/,
      use: {
        ...devices['iPhone 14'],
      },
    },
  ],
});

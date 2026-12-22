// Prove nel browser sulla build, a misura di telefono e di tablet.
import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const locale = '/opt/pw-browsers/chromium';
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: 'line',
  use: {
    actionTimeout: 8_000,
    baseURL: 'http://localhost:4180/interactive-hanzi/',
    locale: 'it-IT',
    timezoneId: 'Europe/Rome',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    launchOptions: existsSync(locale) ? { executablePath: locale } : {},
  },
  webServer: { command: 'node e2e/servi.mjs', port: 4180, reuseExistingServer: false },
});

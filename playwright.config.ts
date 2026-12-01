import { defineConfig } from '@playwright/test';
// Runs against a production server with a seeded LOCAL database (see README). Never point BASE at a live deployment.
const BASE = process.env.BASE ?? 'http://localhost:3100';
export default defineConfig({
  testDir: 'tests/e2e', timeout: 90_000, expect: { timeout: 12_000 }, workers: 1, retries: 0, reporter: [['list']],
  use: { baseURL: BASE, channel: process.env.PW_CHANNEL ?? 'msedge', locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
});

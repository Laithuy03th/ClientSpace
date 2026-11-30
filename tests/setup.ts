import { afterAll } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';

Object.assign(process.env, {
  APP_ENV: 'local', APP_URL: 'http://localhost:3999', MONGODB_URI: process.env.TEST_MONGODB_URI, MONGODB_DB_NAME: 'test_' + Math.random().toString(36).slice(2, 8),
  AUTH_SECRET: 'test-secret-test-secret-test-secret-1234', ENCRYPTION_KEYS: 'v1:' + Buffer.alloc(32, 7).toString('base64url'),
  MEDIA_PROVIDER: 'local', MEDIA_RAW_ENABLED: 'true', LOCAL_MEDIA_DIR: mkdtempSync(path.join(os.tmpdir(), 'cs-media-')), EMAIL_PROVIDER: 'none', AUTH_PASSWORD_ENABLED: 'true',
  SAAS_BANK_NAME: 'Ngân hàng thử nghiệm', SAAS_BANK_ACCOUNT: '000', SAAS_BANK_HOLDER: 'TEST',
});
afterAll(async () => { const { closeDb } = await import('@/lib/db'); await closeDb(); });

import { expect, test } from 'vitest';
import { env } from '@/lib/env';
import { cloud } from '@/modules/media/provider';
import { v2 as sdk } from 'cloudinary';

const set = (o: Record<string, string>) => Object.assign(env(), o);
set({ CLOUDINARY_CLOUD_NAME: 'demo-cloud', CLOUDINARY_API_KEY: '111', CLOUDINARY_API_SECRET: 'not-a-real-secret' });
const folder = 'clientspace/dev/ws1/pr1', publicId = folder + '/abc';
const signed = (f: Record<string, string>) => { const { api_key: _k, signature, ...p } = f; return signature === sdk.utils.api_sign_request(p, 'not-a-real-secret'); };

test.each(['image', 'video'] as const)('%s: dynamic folder mode sends a signed asset_folder', (kind) => {
  set({ CLOUDINARY_FOLDER_MODE: 'dynamic' });
  const t = cloud.uploadTarget(publicId, kind, 1, folder);
  expect(t.url).toBe('https://api.cloudinary.com/v1_1/demo-cloud/' + kind + '/upload');
  expect(t.fields).toMatchObject({ asset_folder: folder, public_id: publicId, type: 'authenticated' });
  expect(signed(t.fields)).toBe(true);
  expect(signed({ ...t.fields, asset_folder: 'clientspace/prod' })).toBe(false);
});
test.each(['image', 'video'] as const)('%s: fixed folder mode places by public_id only', (kind) => {
  set({ CLOUDINARY_FOLDER_MODE: 'fixed' });
  const t = cloud.uploadTarget(publicId, kind, 1, folder);
  expect(t.fields).not.toHaveProperty('asset_folder');
  expect(t.fields.public_id).toBe(publicId);
  expect(signed(t.fields)).toBe(true);
});

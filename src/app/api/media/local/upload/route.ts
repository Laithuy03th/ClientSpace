import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { receiveLocal } from '@/modules/media/provider';

/** Development stand-in for the Cloudinary upload endpoint. Disabled unless MEDIA_PROVIDER=local. */
export const POST = route(async (req) => {
  if (env().MEDIA_PROVIDER !== 'local') fail('NOT_FOUND');
  const f = await req.formData(), g = (k: string) => String(f.get(k) ?? ''), file = f.get('file');
  if (!(file instanceof Blob)) fail('VALIDATION_ERROR');
  return receiveLocal({ publicId: g('public_id'), kind: g('kind'), max: Number(g('max')), exp: Number(g('exp')), signature: g('signature'), file: file as Blob, range: req.headers.get('content-range'), uploadId: req.headers.get('x-unique-upload-id') });
});

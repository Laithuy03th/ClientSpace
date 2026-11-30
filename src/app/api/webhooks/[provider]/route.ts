import { route } from '@/lib/api';
import { env } from '@/lib/env';
import { fail } from '@/lib/errors';
import { receiveWebhook } from '@/modules/ops/integrations';

/** Framework only: with no merchant account configured there is nothing to grant, so events are recorded and ignored. */
export const POST = route<{ provider: string }>(async (req, { params }) => {
  const secret = env().PAYMENT_WEBHOOK_SECRET;
  if (!secret || params.provider !== 'payments') fail('NOT_FOUND');
  const raw = await req.text();
  if (raw.length > 100_000) fail('VALIDATION_ERROR');
  return { status: await receiveWebhook({ provider: 'payments', secret: secret! }, raw, req.headers.get('x-signature'), async () => 'ignored') };
}, { csrf: false });

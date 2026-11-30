import { z } from 'zod';
import { readJson, route } from '@/lib/api';
import { rateLimit } from '@/lib/guard';
import { clientIp } from '@/lib/session';
import { parse } from '@/lib/validate';
import { track } from '@/modules/ops/events';
import { cleanUtm } from '@/modules/admin/service';

const body = z.object({ e: z.literal('cta_click'), at: z.string().regex(/^[a-z0-9-]{1,40}$/), utm: z.string().max(400).optional() });
export const POST = route(async (req) => {
  await rateLimit('telemetry', await clientIp(), 40, 600_000);
  const i = parse(body, await readJson(req, 2000));
  await track('cta_click', { props: { at: i.at, ...cleanUtm(i.utm) } });
});

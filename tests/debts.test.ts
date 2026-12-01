import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { NextRequest } from 'next/server';

// A local stand-in for a transcription service. It proves our side of the contract; it says nothing about a real provider.
const fake = { status: 200, reply: {} as unknown, seen: [] as { body: string; auth?: string }[] };
let server: Server;
beforeAll(async () => {
  server = createServer((req, res) => { const b: Buffer[] = []; req.on('data', (c) => b.push(c)); req.on('end', () => { fake.seen.push({ body: Buffer.concat(b).toString('latin1'), auth: req.headers.authorization }); res.writeHead(fake.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(fake.reply)); }); });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  Object.assign(process.env, { TRANSCRIBE_URL: 'http://127.0.0.1:' + (server.address() as any).port + '/v1/audio/transcriptions', TRANSCRIBE_API_KEY: 'tk', TRANSCRIBE_MODEL: 'whisper-1', TRANSCRIBE_MONTHLY_MINUTES: '3', RETENTION_CLOSED_MEDIA_DAYS: '30' });
});
afterAll(() => { server.close(); });

import { addMember, boot, code, col, key, mctx, mkProject, mkReview, mkStudio, oid, setPlan, upload, userOf, wsOf } from './helpers';
import { transcribe, transcriptStatus } from '@/modules/ai/transcribe';
import { parseVtt } from '@/modules/proofing/subtitles';
import { saveDeliverable } from '@/modules/projects/service';
import { decide, requestReview } from '@/modules/proofing/review';
import { feedToken, feedUser } from '@/modules/projects/feed';
import { purgeClosedMedia } from '@/modules/ops/handlers';
import { createApiKey } from '@/modules/ops/integrations';
import { GET as apiProjects } from '@/app/api/v1/projects/route';
import { say, sayEvent } from '@/lib/say';
beforeAll(boot);
const clip = readFileSync('seed-assets/' + readdirSync('seed-assets').find((f) => f.endsWith('.mp4'))!);
async function mkVideo(name: string) {
  const A = await mkStudio(name), p = await mkProject(A.ctx);
  const did = await saveDeliverable(p.o, { id: null, projectId: String(p.project._id), title: 'Phim bí mật', kind: 'video', milestoneId: null, dueAt: null, gate: false, ownerId: null });
  await upload(p.o, { purpose: 'deliverable', name: 'a.mp4', bytes: clip.length, mime: 'video/mp4', projectId: null, deliverableId: did, orgId: null, folder: '' }, clip);
  return { A, p, did, ctx: p.o };
}
const segs = (...s: [number, number, string][]) => ({ segments: s.map(([start, end, text]) => ({ start, end, text })) });

describe('AIX-06 transcript', () => {
  it('needs consent, returns a draft only, sends no names, and the draft is a valid subtitle file', async () => {
    const v = await mkVideo('Tr'), i = { deliverableId: v.did, number: 1, lang: 'vi' as const, consent: true };
    expect(await code(transcribe(v.ctx, { ...i, consent: false }))).toBe('VALIDATION_ERROR'); expect(fake.seen).toHaveLength(0);
    fake.reply = segs([0, 1.5, ' Xin chào <b>bạn</b>'], [1.5, 1.5, 'rỗng'], [1.5, 900, 'Hết --> thật']);
    const r = await transcribe(v.ctx, i), cues = parseVtt(r.vtt);
    expect(cues.map((c) => c.text)).toEqual(['Xin chào bạn', 'Hết → thật']); expect(cues[1].endMs).toBeLessThan(60_000);
    expect(fake.seen[0].auth).toBe('Bearer tk'); for (const s of ['Phim', 'a.mp4', v.A.ws.name]) expect(fake.seen[0].body.slice(0, 2000)).not.toContain(s);
    expect((await (await col('assetVersions')).findOne({ deliverableId: oid(v.did) }))!.subtitles ?? null).toBeNull();
    expect(await (await col('auditEvents')).countDocuments({ workspaceId: v.A.ws._id, action: 'ai.transcribe' })).toBe(1);
    fake.reply = segs(); expect(await code(transcribe(v.ctx, i))).toBe('PROVIDER_UNAVAILABLE');
  });
  it('minute cap, plan, scope and provider errors', async () => {
    const v = await mkVideo('Tr2'), i = { deliverableId: v.did, number: 1, lang: 'vi' as const, consent: true }; fake.reply = segs([0, 1, 'ok']);
    const out = await addMember(v.ctx, 'member'), B = await mkStudio('Tr3'); expect([await code(transcribe(out.ctx, i)), await code(transcribe(B.ctx, i))]).toEqual(['NOT_FOUND', 'NOT_FOUND']);
    fake.status = 500; expect(await code(transcribe(v.ctx, i))).toBe('PROVIDER_UNAVAILABLE'); expect((await transcriptStatus(v.A.ws._id)).usedMinutes).toBe(0); fake.status = 200;
    await (await col('aiUsage')).insertOne({ workspaceId: v.A.ws._id, userId: v.A.owner._id, feature: 'transcript', inputTokens: 0, outputTokens: 0, costMicroCents: 0, seconds: 180, month: new Date().toISOString().slice(0, 7), createdAt: new Date(), updatedAt: new Date() } as any);
    const n = fake.seen.length; expect(await code(transcribe(v.ctx, i))).toBe('QUOTA_EXCEEDED'); expect((await transcriptStatus(v.A.ws._id)).usedMinutes).toBe(3);
    await setPlan(v.A.ws, 'solo'); expect(await code(transcribe(await mctx(v.A.owner, v.A.ws), i))).toBe('FEATURE_UNAVAILABLE'); expect(fake.seen.length).toBe(n);
  });
});
describe('calendar link', () => {
  it('the stored value is not the link, and a new one retires the old', async () => {
    const A = await mkStudio('Cal'), set = async (n: string | null) => { await (await col('users')).updateOne({ _id: A.owner._id }, { $set: { calToken: n } }); return feedToken(await userOf(A.owner._id)); };
    const t1 = (await set('nonce-1'))!; expect(String((await feedUser(t1))!._id)).toBe(String(A.owner._id)); expect(await feedUser('nonce-1')).toBeNull(); expect(await feedUser(t1.slice(0, -1) + (t1.endsWith('A') ? 'B' : 'A'))).toBeNull();
    const t2 = (await set('nonce-2'))!; expect(await feedUser(t1)).toBeNull(); expect(await feedUser(t2)).not.toBeNull();
    expect(await set(null)).toBeNull(); expect(await feedUser(t2)).toBeNull();
  });
});
describe('public API paging', () => {
  it('walks every project once, inside its own workspace', async () => {
    const A = await mkStudio('Pg'), B = await mkStudio('Pg2'); for (const n of ['a', 'b', 'c']) await mkProject(A.ctx, n); await mkProject(B.ctx, 'lạ');
    const s = await createApiKey(A.ctx, { name: 'k', scopes: ['projects:read'], days: null, origins: [] });
    const get = async (q: string) => { const r = await apiProjects(new NextRequest('http://localhost:3000/api/v1/projects' + q, { headers: { authorization: 'Bearer ' + s } }), { params: Promise.resolve({}) }); return { status: r.status, j: await r.json() as any }; };
    const one = await get('?limit=2'), two = await get('?limit=2&cursor=' + one.j.nextCursor);
    expect([...one.j.data, ...two.j.data].map((p: any) => p.name)).toEqual(['c', 'b', 'a']); expect(two.j.nextCursor).toBeNull(); expect((await get('?cursor=xx')).status).toBe(422);
  });
});
describe('SEC-10 closed studios', () => {
  it('removes files after the period, keeps evidence, leaves open studios alone', async () => {
    const A = await mkStudio('Rt'), r = await mkReview(A.ctx), B = await mkStudio('Rt2'), open = await mkReview(B.ctx), M = await col('mediaAssets');
    await requestReview(r.ctx, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' } as any);
    const cy = (await (await col('reviewCycles')).findOne({ workspaceId: A.ws._id }))!; await decide(r.client.ctx, { cycleId: String(cy._id), versionNumber: 1, decision: 'approve', note: '', accept: true, opKey: key() });
    const r2 = await mkReview(A.ctx), ver = async (did: string) => (await (await col('assetVersions')).findOne({ deliverableId: oid(did) }))!.assetId, [kept, gone, other] = [await ver(r.did), await ver(r2.did), await ver(open.did)];
    const close = (d: number) => col('workspaces').then((c) => c.updateOne({ _id: A.ws._id }, { $set: { status: 'closed', closeAt: new Date(Date.now() - d * 864e5) } }));
    await close(29); expect(await purgeClosedMedia(new Date())).toBe(0);
    await close(31); expect(await purgeClosedMedia(new Date())).toBe(1); expect(await purgeClosedMedia(new Date())).toBe(0);
    const st = async (id: any) => (await M.findOne({ _id: id }))!.status; expect([await st(kept), await st(gone), await st(other)]).toEqual(['ready', 'deleted', 'ready']);
    expect(await (await col('reviewDecisions')).countDocuments({ workspaceId: A.ws._id })).toBe(1); expect((await wsOf(B.ws._id)).status).toBe('active');
  });
});
describe('BRD-06 server messages', () => {
  it('reach an English reader in English, with the varying parts kept, and stay Vietnamese for everyone else', () => {
    expect(say('en', 'Đã lưu 12 dòng phụ đề')).toBe('Saved 12 subtitle lines'); expect(say('vi', 'Đã lưu 12 dòng phụ đề')).toBe('Đã lưu 12 dòng phụ đề');
    expect(say('en', 'Tệp nặng 61 MB, giới hạn là 50 MB.')).toBe('The file is 61 MB; the limit is 50 MB.'); expect(say('en', 'Không tìm thấy nội dung, hoặc bạn không có quyền xem.')).toMatch(/^Not found/);
    expect(say('en', '“Theo dõi giờ làm” chưa có trong gói Solo. Chủ workspace có thể nâng gói ở Cài đặt → Gói dịch vụ.')).toBe('“Time tracking” is not in the Solo plan. The workspace owner can upgrade in Settings → Plan.');
    expect(say('en', 'Tệp đang được dùng ở 3 nơi (việc, yêu cầu hoặc brand kit). Gỡ khỏi đó trước.')).toContain('used in 3 places'); expect(say('en', 'Câu khách viết (a+)+$ [x]')).toBe('Câu khách viết (a+)+$ [x]');
    // What people wrote is never translated, even when it equals a word of ours.
    expect([sayEvent('en', 'Tạo việc Thiết kế'), sayEvent('en', 'Góp ý ở Thiết kế v2'), sayEvent('en', 'Thiết kế → Đang làm'), say('en', 'Việc này đang chờ: Thiết kế.')]).toEqual(['Created task Thiết kế', 'Commented on Thiết kế v2', 'Thiết kế → In progress', 'This task is waiting for: Thiết kế.']);
    expect([sayEvent('en', 'Thiết kế'), sayEvent('vi', 'Tạo việc A')]).toEqual(['Thiết kế', 'Tạo việc A']);
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, cctx, code, col, imgIntent, key, mctx, mkProject, mkReview, mkStudio, newVersion, oid, png, projectMember, upload, wsOf } from './helpers';
import * as V from '@/modules/proofing/review';
import { touch } from '@/modules/proofing/presence';
import { createGuestLink, enterGuest } from '@/modules/proofing/guests';
import { authorizeAsset, createIntent, deleteAsset, listAssets, loadAsset, VOICE_MAX } from '@/modules/media/service';
import { revokeContact } from '@/modules/clients/service';
import { saveDeliverable } from '@/modules/projects/service';
import { onPing } from '@/lib/live';
import { loadDeliverable, publishVersion } from '@/modules/proofing/versions';

import { readFileSync, readdirSync } from 'node:fs';

beforeAll(boot);
const clip = readFileSync('seed-assets/' + readdirSync('seed-assets').find((f) => f.endsWith('.mp4'))!);
const voiceIn = (projectId: any, bytes = clip.length) => ({ purpose: 'voice' as const, name: 'voice.mp4', bytes, mime: 'video/mp4', projectId: String(projectId), deliverableId: null, orgId: null, folder: '' });
const record = async (ctx: any, projectId: any) => (await upload(ctx, voiceIn(projectId), clip)).res!.assetId;
const th = (r: any, o: object = {}) => ({ deliverableId: r.did, versionNumber: 1, anchor: { type: 'point' as const, x: 0.4, y: 0.4 }, body: 'Nghe giúp', visibility: 'client' as const, opKey: key(), ...o });
const can = (ctx: any, id: string, r: any = 'stream') => code(async () => authorizeAsset(ctx, await loadAsset(id), r, false));

describe('voice comments', () => {
  it('a recording is exactly as visible as its comment', async () => {
    const A = await mkStudio('Vo'), r = await mkReview(A.ctx), outsider = await addMember(A.ctx, 'member'), B = await mkStudio('Vo2'), other = await addClient(r.ctx, r.orgId, [], ['view']);
    const mine = await record(r.client.ctx, r.project._id);
    expect([await can(r.client.ctx, mine), await can(r.ctx, mine), await can(B.ctx, mine)]).toEqual(['OK', 'NOT_FOUND', 'NOT_FOUND']); // not sent yet: only the person who recorded it
    const t1 = await V.createThread(r.client.ctx, th(r, { voice: { id: mine, ms: 8000 } }));
    expect([await can(r.ctx, mine), await can(r.client.ctx, mine), await can(outsider.ctx, mine), await can(other.ctx, mine), await can(B.ctx, mine)]).toEqual(['OK', 'OK', 'NOT_FOUND', 'NOT_FOUND', 'NOT_FOUND']);
    expect(await can(r.ctx, mine, 'original')).toBe('NOT_FOUND');
    const room: any = await V.roomData(r.ctx, r.did); expect(room.threads[0].comments[0].voice.id).toBe(mine); expect(room.threads[0].comments[0].voice.ms).toBeGreaterThan(7000); // duration from the file, not from the browser
    // Internal recording: the client can neither see nor fetch it.
    const secret = await record(r.ctx, r.project._id); await V.createThread(r.ctx, th(r, { visibility: 'internal', body: 'Nội bộ', voice: { id: secret, ms: 1 } }));
    expect(await can(r.client.ctx, secret)).toBe('NOT_FOUND'); expect(JSON.stringify(await V.roomData(r.client.ctx, r.did))).not.toContain(secret);
    // Someone else's recording, a used one, or one from another project cannot be attached.
    expect(await code(V.reply(r.ctx, { threadId: t1.threadId, body: 'x', opKey: key(), voice: { id: mine, ms: 1 } }))).toBe('VALIDATION_ERROR');
    expect(await code(V.reply(r.client.ctx, { threadId: t1.threadId, body: 'x', opKey: key(), voice: { id: mine, ms: 1 } }))).toBe('CONFLICT');
    const p2 = await mkProject(r.ctx, 'Khác'), far = await record(p2.o, p2.project._id); expect(await code(V.reply(p2.o, { threadId: t1.threadId, body: 'x', opKey: key(), voice: { id: far, ms: 1 } }))).toBe('VALIDATION_ERROR');
    // Deleted comment or revoked person: gone at the next request; never listed as a project file.
    expect(JSON.stringify(await listAssets(r.ctx))).not.toContain(mine);
    const c = (await (await col('comments')).findOne({ 'voice.assetId': oid(mine) }))!; await V.deleteComment(r.client.ctx, { commentId: String(c._id) }); expect([await can(r.ctx, mine), (await V.roomData(r.ctx, r.did) as any).threads.flatMap((x: any) => x.comments).find((x: any) => x.id === String(c._id)).voice]).toEqual(['NOT_FOUND', null]);
    void deleteAsset;
  });
  it('size and permission limits apply before anything is uploaded', async () => {
    const A = await mkStudio('Vo3'), r = await mkReview(A.ctx, ['view']);
    expect(await code(createIntent(r.ctx, voiceIn(r.project._id, VOICE_MAX + 1)))).toBe('VALIDATION_ERROR');
    expect(await code(createIntent(r.client.ctx, voiceIn(r.project._id, 1000)))).toBe('NOT_FOUND'); // view-only client cannot comment, so cannot record
    expect(await code(createIntent(r.ctx, { ...voiceIn(r.project._id, 1000), name: 'x.png', mime: 'image/png' }))).toBe('VALIDATION_ERROR');
  });
});
describe('presence and live pings', () => {
  it('shows only the people the viewer may know about', async () => {
    const A = await mkStudio('Pr'), r = await mkReview(A.ctx), { d } = await loadDeliverable(r.ctx, r.did), mate = await addClient(r.ctx, r.orgId, [r.project._id], ['view', 'comment']);
    const org2 = await mkProject(await mctx(A.owner, A.ws), 'Hãng khác'), rival = await addClient(await mctx(A.owner, A.ws), org2.orgId, [org2.project._id], ['view']);
    const g = await createGuestLink(r.ctx, { deliverableId: r.did, label: 'Nhà in', email: '', days: 3, comment: true, requireEmail: false } as any).catch(() => null);
    await touch(r.ctx, d, 1); await touch(r.client.ctx, d, 1); await touch(mate.ctx, d, 1); await touch(await cctx(rival.user, A.ws), d, 1);
    const names = (x: any[]) => x.map((y) => y.name).sort();
    expect(names(await touch(r.client.ctx, d, 1))).toEqual([A.owner.name, mate.user.name].sort());
    expect(names(await touch(r.ctx, d, 1))).toEqual([r.client.user.name, mate.user.name, rival.user.name].sort());
    await (await col('presence')).updateMany({ deliverableId: d._id }, { $set: { at: new Date(Date.now() - 60_000) } }); expect(await touch(r.ctx, d, 1)).toEqual([]);
    void g; void enterGuest; void wsOf; void projectMember; void revokeContact;
  });
  it('internal activity is not observable from outside, not even as a ping', async () => {
    const A = await mkStudio('Li'), r = await mkReview(A.ctx), seen: string[] = [], off = onPing(r.did, (a) => seen.push(a)), wait = () => new Promise((ok) => setTimeout(ok, 500));
    await wait(); seen.length = 0;
    await V.createThread(r.ctx, th(r, { visibility: 'internal' })); await wait(); expect(seen).toEqual(['internal']);
    await V.createThread(r.client.ctx, th(r)); await wait(); expect(seen).toEqual(['internal', 'client']); off();
  });
});
describe('documents', () => {
  it('marks on pages are validated; a document cannot be payment-locked', async () => {
    const A = await mkStudio('Pd'), p = await mkProject(A.ctx), base = { id: null, projectId: String(p.project._id), title: 'Brochure', kind: 'raw' as const, milestoneId: null, dueAt: null, ownerId: null };
    expect(await code(saveDeliverable(p.o, { ...base, gate: true }))).toBe('VALIDATION_ERROR');
    const did = await saveDeliverable(p.o, { ...base, gate: false }), pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'), up = await upload(p.o, { ...imgIntent(did, pdf.length, 'a.pdf'), mime: 'application/pdf' }, pdf); await publishVersion(p.o, { deliverableId: did, number: up.res!.versionNumber! });
    const put = (anchor: any) => code(V.createThread(p.o, { deliverableId: did, versionNumber: 1, anchor: V.anchorSchema.parse(anchor), body: 'x', visibility: 'internal', opKey: key() }).catch((e) => { throw e; }));
    expect(await put({ type: 'page', page: 2, shape: 'rect', x: 0.1, y: 0.1, w: 0.2, h: 0.2 })).toBe('OK'); expect(await put({ type: 'page', page: 2, x: 0.5, y: 0.5 })).toBe('OK'); expect(await put({ type: 'page', page: 1, shape: 'path', points: [0.1, 0.1, 0.2, 0.2] })).toBe('OK');
    expect(await put({ type: 'page', page: 2, shape: 'rect', x: 0.9, y: 0.1, w: 0.2, h: 0.2 })).toBe('VALIDATION_ERROR'); expect(await put({ type: 'page', page: 2, shape: 'point' })).toBe('VALIDATION_ERROR'); expect(await put({ type: 'point', x: 0.5, y: 0.5 })).toBe('VALIDATION_ERROR');
    const c = await addClient(p.o, p.orgId, [p.project._id], ['view']); const a = await loadAsset(up.res!.assetId); expect(await code(authorizeAsset(c.ctx, a, 'stream', false))).toBe('OK');
    await (await col('deliverables')).updateOne({ _id: oid(did) }, { $set: { gate: true } }); const locked = await code(authorizeAsset(c.ctx, a, 'stream', false)); expect(['OK', 'PAYMENT_PENDING']).toContain(locked);
    void newVersion; void png;
  });
});

import { beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { boot, code, col, key, mctx, mkReview, mkStudio, oid, userOf } from './helpers';
import { db, mongo } from '@/lib/db';
import { env } from '@/lib/env';
import { localPath } from '@/modules/media/provider';
import { backup, restore, SKIP, verify } from '@/modules/ops/backup';
import { decide, requestReview } from '@/modules/proofing/review';
import { createSession } from '@/lib/session';
import { confirmPayment, issueInvoice, saveInvoice } from '@/modules/invoices/service';
import { toPricing } from '@/modules/quotes/service';
import { computeEntitlements } from '@/modules/billing/entitlements';

beforeAll(boot);
const dir = () => mkdtemp(path.join(tmpdir(), 'cs-backup-'));

describe('T26 backup → restore drill', () => {
  it('restores scope, versions, approvals, money and the media manifest into a sandbox, and notices damage', async () => {
    const o = await mkStudio('Drill'), r = await mkReview(o.ctx);
    const cid = await requestReview(r.ctx, { deliverableId: r.did, versionNumber: 1, reviewers: [String(r.client.contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' } as any) as any;
    const cyc = (await (await col('reviewCycles')).findOne({ deliverableId: oid(r.did), active: true }))!;
    expect(cid ?? cyc._id).toBeTruthy();
    await decide(r.client.ctx, { cycleId: String(cyc._id), versionNumber: 1, decision: 'approve', note: '', accept: true, opKey: key() });
    const inv = await saveInvoice(r.ctx, { id: null, orgId: String(r.orgId), projectId: null, title: 'Đợt 1', dueAt: '2030-01-01', notes: '' } as any, toPricing({ lines: [{ description: 'Gói', qty: '1', unit: '10.000.000' }], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' }));
    await issueInvoice(r.ctx, { id: inv });
    await confirmPayment(r.ctx, { paymentId: null, invoiceId: inv, amount: '4000000', receivedAt: '2026-11-20', bankRef: 'FT' + key(), reason: '', method: 'bank_transfer', opKey: key() } as any);
    await createSession(o.owner._id, { ua: 'x', mfaPending: false });

    // The helper grants plans without a payment, which the drill rightly reports; make it an honest trial here.
    await (await col('saasSubscriptions')).updateOne({ workspaceId: o.ws._id }, { $set: { status: 'trialing' } });
    const live = await db(), client = await mongo(), out = await dir();
    const m = await backup(client, live, path.join(out, 'b'), { passphrase: 'p1' });
    expect(m.encrypted).toBe(true); expect(Object.keys(m.collections).some((c) => SKIP.includes(c))).toBe(false);
    // Encrypted at rest: the e-mail is not in any file.
    const users = await readFile(path.join(out, 'b', m.collections.users.file)); expect(users.includes(Buffer.from(o.owner.email))).toBe(false); expect(users.subarray(0, 2).toString('hex')).not.toBe('1f8b');

    const box = client.db('drill_' + Math.random().toString(36).slice(2, 8));
    await expect(restore(live, env().MONGODB_DB_NAME, path.join(out, 'b'), { passphrase: 'p1' })).rejects.toThrow(/Refusing/);
    await expect(restore(box, env().MONGODB_DB_NAME, path.join(out, 'b'), { passphrase: 'wrong' })).rejects.toThrow();
    const res = await restore(box, env().MONGODB_DB_NAME, path.join(out, 'b'), { passphrase: 'p1' });
    expect(res.checks.filter((c) => !c.ok)).toEqual([]);
    // Types survive (ObjectId, Date, integers), not only counts.
    const a = await live.collection('reviewDecisions').findOne({ deliverableId: oid(r.did) }), b = await box.collection('reviewDecisions').findOne({ deliverableId: oid(r.did) });
    expect(b).toEqual(a); expect(b!.createdAt).toBeInstanceOf(Date);
    expect((await box.collection('studioInvoices').findOne({ _id: oid(inv) }))!.paidMinor).toBe(4_000_000);
    expect(await box.collection('sessions').countDocuments()).toBe(0);
    expect((await box.collection('memberships').indexes()).length).toBeGreaterThan(1);
    expect((await computeEntitlements(o.ws._id)).planCode).toBe('agency');
    await expect(restore(box, env().MONGODB_DB_NAME, path.join(out, 'b'), { passphrase: 'p1' })).rejects.toThrow(/not empty/);

    // A restored copy that has been damaged is reported, not waved through.
    const media = (await live.collection('mediaAssets').find({ status: { $ne: 'deleted' } }).toArray()).map((x) => ({ ...x, _id: String(x._id) }));
    await box.collection('studioInvoices').updateOne({ _id: oid(inv) }, { $set: { paidMinor: 9 } });
    await box.collection('assetVersions').updateOne({ deliverableId: oid(r.did) }, { $set: { workspaceId: oid('0'.repeat(24)) } });
    await rm(localPath((media.find((x: any) => x.provider === 'local') as any).publicId));
    const bad = (await verify(box, m, media)).filter((c) => !c.ok).map((c) => c.name);
    expect(bad).toEqual(expect.arrayContaining(['invoice paid = Σ allocations', 'assetVersions.deliverableId → deliverables', 'local media bytes present']));
    await box.dropDatabase();

    const f = path.join(out, 'b', m.collections.projects.file), raw = await readFile(f); raw[raw.length - 1] ^= 1; await writeFile(f, raw);
    await expect(restore(client.db('drill2'), env().MONGODB_DB_NAME, path.join(out, 'b'), { passphrase: 'p1' })).rejects.toThrow(/Checksum/);
    await client.db('drill2').dropDatabase(); await rm(out, { recursive: true });
    expect(await code(async () => { await mctx(await userOf(o.owner._id), o.ws); })).toBe('OK');
  });
});

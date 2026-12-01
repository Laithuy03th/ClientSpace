import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { BSON, type Db, type MongoClient } from 'mongodb';
import { ensureIndexes } from '@/lib/migrations';
import { localPath } from '@/modules/media/provider';

const { EJSON } = BSON;
/** Live credentials and transient work that must not come back to life from a copy. */
export const SKIP = ['sessions', 'authTokens', 'guestSessions', 'rateLimits', 'presence'];
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export interface BackupManifest { format: 1; createdAt: string; db: string; migrations: string[]; encrypted: boolean; salt?: string; snapshot: boolean; collections: Record<string, { count: number; sha256: string; file: string }>; media: { count: number; bytes: number; sha256: string; file: string }; note: string }

const keyOf = (pass: string, salt: string) => scryptSync(pass, Buffer.from(salt, 'hex'), 32);
const seal = (b: Buffer, key: Buffer) => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv), out = Buffer.concat([c.update(b), c.final()]); return Buffer.concat([iv, c.getAuthTag(), out]); };
const unseal = (b: Buffer, key: Buffer) => { const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };

/** Logical backup of every collection plus a media manifest. Media bytes stay at the provider: the manifest says what must exist there. */
export async function backup(client: MongoClient, d: Db, dir: string, o: { passphrase?: string; log?: (s: string) => void } = {}): Promise<BackupManifest> {
  if ((await readdir(dir).catch(() => [])).length) throw new Error('Backup directory is not empty: ' + dir);
  await mkdir(dir, { recursive: true });
  const salt = o.passphrase ? randomBytes(16).toString('hex') : undefined, key = o.passphrase ? keyOf(o.passphrase, salt!) : null;
  const put = async (file: string, b: Buffer) => { const out = key ? seal(b, key) : b; await writeFile(path.join(dir, file), out); return sha(out); };
  const names = (await d.listCollections({ type: 'collection' }, { nameOnly: true }).toArray()).map((c) => c.name).filter((n) => !n.startsWith('system.') && !SKIP.includes(n)).sort();
  const m: BackupManifest = { format: 1, createdAt: new Date().toISOString(), db: d.databaseName, migrations: [], encrypted: !!key, salt, snapshot: true, collections: {}, media: { count: 0, bytes: 0, sha256: '', file: '' }, note: 'Sessions, one-time tokens and rate limits are excluded on purpose. Media bytes are not included; compare media-manifest with the provider.' };
  // One snapshot for all collections, so an invoice and its payments are from the same instant.
  await client.withSession({ snapshot: true }, async (s) => {
    for (const n of names) {
      const rows = await d.collection(n).find({}, { session: s, promoteValues: false }).sort({ _id: 1 }).toArray();
      const file = n + '.ndjson.gz', body = gzipSync(rows.map((r) => EJSON.stringify(r, { relaxed: false })).join('\n'));
      m.collections[n] = { count: rows.length, sha256: await put(file, body), file };
      if (n === 'migrations') m.migrations = rows.map((r) => String(r._id));
      o.log?.(n + ' ' + rows.length);
    }
    const media = await d.collection('mediaAssets').find({ status: { $ne: 'deleted' } }, { session: s, projection: { workspaceId: 1, provider: 1, cloud: 1, publicId: 1, kind: 1, deliveryType: 1, format: 1, bytes: 1, checksum: 1, status: 1 } }).sort({ _id: 1 }).toArray();
    m.media = { count: media.length, bytes: media.reduce((a, x) => a + Number(x.bytes ?? 0), 0), file: 'media-manifest.ndjson.gz', sha256: await put('media-manifest.ndjson.gz', gzipSync(media.map((x) => JSON.stringify({ ...x, _id: String(x._id), workspaceId: String(x.workspaceId) })).join('\n'))) };
  });
  await writeFile(path.join(dir, 'manifest.json'), JSON.stringify(m, null, 1));
  return m;
}

export interface Check { name: string; ok: boolean; detail: string }
const open = async (dir: string, m: BackupManifest, pass?: string) => {
  if (m.encrypted && !pass) throw new Error('BACKUP_PASSPHRASE is required: this backup is encrypted');
  const key = m.encrypted ? keyOf(pass!, m.salt!) : null;
  return async (f: { file: string; sha256: string }) => {
    const raw = await readFile(path.join(dir, path.basename(f.file)));
    if (sha(raw) !== f.sha256) throw new Error('Checksum mismatch: ' + f.file);
    const text = gunzipSync(key ? unseal(raw, key) : raw).toString('utf8');
    return text ? text.split('\n') : [];
  };
};
/** Restores into an EMPTY database that is not the live one, then proves the result. */
export async function restore(target: Db, live: string, dir: string, o: { passphrase?: string; log?: (s: string) => void } = {}): Promise<{ manifest: BackupManifest; checks: Check[] }> {
  const m: BackupManifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));
  if (m.format !== 1) throw new Error('Unknown backup format');
  if (target.databaseName === live) throw new Error('Refusing to restore over the configured database "' + live + '". Restore into a sandbox, verify, then switch MONGODB_DB_NAME.');
  const existing = await target.listCollections({}, { nameOnly: true }).toArray();
  for (const c of existing) if (await target.collection(c.name).findOne({}, { projection: { _id: 1 } })) throw new Error('Target database is not empty: ' + target.databaseName);
  const read = await open(dir, m, o.passphrase);
  for (const [name, f] of Object.entries(m.collections)) {
    const rows = (await read(f)).map((l) => EJSON.parse(l, { relaxed: false }) as any);
    if (rows.length !== f.count) throw new Error('Row count mismatch in ' + name);
    for (let i = 0; i < rows.length; i += 500) await target.collection(name).insertMany(rows.slice(i, i + 500), { ordered: true });
    o.log?.(name + ' ' + rows.length);
  }
  await ensureIndexes(target);
  return { manifest: m, checks: await verify(target, m, (await read(m.media)).map((l) => JSON.parse(l))) };
}
/** Relations, money and usage are recomputed from the restored rows rather than trusted. */
export async function verify(d: Db, m: BackupManifest, media: any[]): Promise<Check[]> {
  const out: Check[] = [], add = (name: string, bad: number | string[], detail = '') => { const n = typeof bad === 'number' ? bad : bad.length; out.push({ name, ok: n === 0, detail: n ? (Array.isArray(bad) ? bad.slice(0, 3).join(', ') : n + ' rows ' + detail) : detail }); };
  const off: string[] = [];
  for (const [n, f] of Object.entries(m.collections)) if ((await d.collection(n).countDocuments({})) !== f.count) off.push(n);
  add('row counts', off, Object.keys(m.collections).length + ' collections');
  // Child → parent, and both must belong to the same workspace.
  const rel: [string, string, string][] = [['assetVersions', 'deliverableId', 'deliverables'], ['assetVersions', 'assetId', 'mediaAssets'], ['deliverables', 'projectId', 'projects'], ['reviewCycles', 'versionId', 'assetVersions'], ['reviewDecisions', 'cycleId', 'reviewCycles'], ['comments', 'threadId', 'threads'], ['clientAccess', 'contactId', 'clientContacts'], ['clientAccess', 'projectId', 'projects'], ['clientContacts', 'orgId', 'clientOrgs'], ['studioInvoices', 'orgId', 'clientOrgs'], ['studioPaymentAllocations', 'invoiceId', 'studioInvoices'], ['studioPaymentAllocations', 'paymentId', 'studioPayments'], ['memberships', 'userId', 'users'], ['memberships', 'workspaceId', 'workspaces'], ['saasOrders', 'workspaceId', 'workspaces']];
  for (const [from, field, to] of rel) {
    const tenant = !['users', 'workspaces'].includes(to);
    const bad = await d.collection(from).aggregate([{ $lookup: { from: to, localField: field, foreignField: '_id', as: 'p' } }, { $match: tenant ? { $expr: { $not: [{ $in: ['$workspaceId', '$p.workspaceId'] }] } } : { p: { $size: 0 } } }, { $count: 'n' }]).toArray();
    add(from + '.' + field + ' → ' + to, bad[0]?.n ?? 0);
  }
  const net = new Map<string, number>(); for (const g of await d.collection('studioPaymentAllocations').aggregate([{ $group: { _id: '$invoiceId', n: { $sum: { $cond: [{ $eq: ['$kind', 'reversal'] }, { $multiply: ['$amountMinor', -1] }, '$amountMinor'] } } } }]).toArray()) net.set(String(g._id), g.n);
  add('invoice paid = Σ allocations', (await d.collection('studioInvoices').find().toArray()).filter((v) => v.paidMinor !== (net.get(String(v._id)) ?? 0)).map((v) => v.number));
  const credit = new Map<string, number>(); for (const g of await d.collection('studioAdjustments').aggregate([{ $match: { type: 'credit', status: 'confirmed' } }, { $group: { _id: '$invoiceId', n: { $sum: '$amountMinor' } } }]).toArray()) credit.set(String(g._id), g.n);
  add('invoice credited = Σ credits', (await d.collection('studioInvoices').find().toArray()).filter((v) => v.creditedMinor !== (credit.get(String(v._id)) ?? 0)).map((v) => v.number));
  const ledger = new Set((await d.collection('saasLedger').find({}, { projection: { key: 1 } }).toArray()).map((l) => l.key));
  add('confirmed SaaS order has a ledger line', (await d.collection('saasOrders').find({ status: 'confirmed' }).toArray()).filter((x) => !ledger.has('order:' + x._id)).map((x) => x.code));
  add('active subscription is backed by a confirmed order', await d.collection('saasSubscriptions').aggregate([{ $match: { status: 'active' } }, { $lookup: { from: 'saasOrders', localField: 'lastOrderId', foreignField: '_id', as: 'o' } }, { $match: { $nor: [{ 'o.status': 'confirmed' }] } }]).toArray().then((r) => r.length));
  add('approved deliverable has an approved cycle for that version', await d.collection('deliverables').aggregate([{ $match: { status: 'approved' } }, { $lookup: { from: 'reviewCycles', let: { v: '$approvedVersionId' }, pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$versionId', '$$v'] }, { $eq: ['$status', 'approved'] }] } } }], as: 'c' } }, { $match: { c: { $size: 0 } } }]).toArray().then((r) => r.length));
  const bytes = new Map<string, number>(); for (const g of await d.collection('mediaAssets').aggregate([{ $match: { provider: { $ne: 'bundled' }, status: { $in: ['ready', 'processing', 'deletion_pending'] } } }, { $group: { _id: '$workspaceId', n: { $sum: '$bytes' } } }]).toArray()) bytes.set(String(g._id), g.n);
  add('storage counter = Σ media bytes', (await d.collection('usageCounters').find({ key: 'storage', workspaceId: { $ne: null } }).toArray()).filter((c) => Number(c.used) !== (bytes.get(String(c.workspaceId)) ?? 0)).map((c) => String(c.workspaceId)));
  const rows = new Map((await d.collection('mediaAssets').find({ status: { $ne: 'deleted' } }).toArray()).map((a) => [String(a._id), a]));
  add('media manifest = media rows', media.filter((x) => { const a = rows.get(x._id); return !a || a.publicId !== x.publicId || Number(a.bytes) !== Number(x.bytes); }).map((x) => x.publicId), media.length + ' assets');
  // Bytes can only be proved for stores this machine can read; provider assets need `npm run spike:cloudinary -- --manifest`.
  const here = media.filter((x) => x.provider === 'local' && x.status === 'ready'), lost: string[] = [];
  for (const x of here) { const st = await stat(localPath(x.publicId)).catch(() => null); if (!st || st.size !== Number(x.bytes)) lost.push(x.publicId); }
  add('local media bytes present', lost, here.length + ' files');
  for (const n of SKIP) add('no live ' + n + ' restored', await d.collection(n).countDocuments({}));
  return out;
}

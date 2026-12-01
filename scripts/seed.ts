import { randomBytes } from 'node:crypto';
import { closeDb, col, db, ObjectId } from '../src/lib/db';
import { env } from '../src/lib/env';
import { migrate } from '../src/lib/migrations';
import { createUser, hashPassword } from '../src/modules/auth/service';
import { buildStudio, givePlan, join, orgDoc, seedDeliverable, seedVersion } from '../src/modules/demo/service';
import { createWorkspace } from '../src/modules/workspaces/service';
import { buildChain } from '../src/modules/demo/chain';
import { buildClientCtx, buildMemberCtx } from '../src/lib/context';
import { createOrg } from '../src/modules/clients/service';
import { createProject, setProjectStatus } from '../src/modules/projects/service';
import { recount } from '../src/modules/billing/entitlements';
import { stamp } from '../src/modules/ops/events';
import { addDays } from '../src/lib/time';

// Seed people are synthetic: never let a configured SMTP server or provider write to them.
(env() as { EMAIL_PROVIDER: string }).EMAIL_PROVIDER = 'none';

if (env().APP_ENV === 'production') { console.error('Seed is refused when APP_ENV=production.'); process.exit(1); }
// --reset drops the whole database: only ever on this machine, whatever .env points at.
const local = env().MONGODB_URI.startsWith('mongodb://') && env().MONGODB_URI.slice(10).split(/[/?]/)[0].split('@').pop()!.split(',').every((h) => ['127.0.0.1', 'localhost'].includes(h.split(':')[0]));
if (process.argv.includes('--reset') && !local) { console.error('Seed --reset is refused: MONGODB_URI is not a local database.'); process.exit(1); }
const d = await db();
if (process.argv.includes('--reset')) { await d.dropDatabase(); console.log('dropped ' + d.databaseName); }
await migrate(d, { log: console.log });
if (await (await col('workspaces')).findOne({ slug: 'ban-duyet' })) { console.log('Already seeded. Use --reset to rebuild.'); await closeDb(); process.exit(0); }
// No well-known password: SEED_PASSWORD from the environment, or a random one printed once.
const password = process.env.SEED_PASSWORD || randomBytes(9).toString('base64url');
const passwordHash = await hashPassword(password);
const mk = (email: string, name: string, platformRoles: any[] = []) => createUser({ email, name, verified: true, passwordHash, consent: true, platformRoles });
const an = await mk('an@studio.test', 'Minh An'), dang = await mk('dang@studio.test', 'Hải Đăng'), thu = await mk('thu@studio.test', 'Thu Hà'), phuong = await mk('phuong@khach.test', 'Lan Phương');
const bao = await mk('bao@khungtre.test', 'Gia Bảo'), vy = await mk('vy@khungtre.test', 'Khánh Vy'), long = await mk('long@khach.test', 'Đức Long');
const root = await mk('admin@clientspace.test', 'Quản trị nền tảng', ['admin']);
const A = await buildStudio(an, dang, phuong, { slug: 'ban-duyet', name: 'Studio Bàn Duyệt', plan: 'studio', days: 4 });
const member = (ws: ObjectId, u: ObjectId, role: 'admin' | 'manager' | 'member', grants: string[] = []) => col('memberships').then((c) => c.insertOne({ _id: new ObjectId(), workspaceId: ws, userId: u, role, status: 'active', grants, permVersion: 1, ...stamp() }));
await member(A.ws._id, thu._id, 'admin', ['finance.read']);
// Studio 2 — independent tenant; Thu Hà works in both
const wsB = await createWorkspace(bao, { name: 'Khung Tre Film', slug: 'khung-tre', industry: 'video', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' });
await givePlan(wsB._id, 'agency', 25);
await member(wsB._id, vy._id, 'member'); await member(wsB._id, thu._id, 'manager');
const b = async () => (await buildMemberCtx(bao, (await (await col('workspaces')).findOne({ _id: wsB._id }))!, null))!;
let bc = await b();
const org = await createOrg(bc, orgDoc('Vườn Ươm Nhỏ')), pb = await createProject(bc, { name: 'Phim giới thiệu vườn ươm', orgId: String(org) });
await createProject(bc, { name: 'Dự án khách không được xem', orgId: String(org) });
bc = await b(); await setProjectStatus(bc, { id: String(pb._id), status: 'active' });
await join(bc, org, long, [pb._id], ['view', 'comment', 'approve'], { billing: true });
const did = await seedDeliverable(bc, pb._id, 'Đoạn mở đầu', 'video'); await seedVersion(bc, pb._id, did, 'nhip-teaser-v1.mp4', 'Bản thử nhịp dựng.');
// V2: one project that shows the whole decision story, kept apart from the projects other tests rely on
{
  const mc = async () => (await buildMemberCtx(an, (await (await col('workspaces')).findOne({ _id: A.ws._id }))!, { _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() } as any))!, cc = async () => (await buildClientCtx(phuong, (await (await col('workspaces')).findOne({ _id: A.ws._id }))!, { _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() } as any))!;
  const px = await createProject(await mc(), { name: 'Biển hiệu cửa hàng trà', orgId: String(A.orgs.tra) }); await setProjectStatus(await mc(), { id: String(px._id), status: 'active' });
  const con = (await (await col('clientContacts')).findOne({ workspaceId: A.ws._id, orgId: A.orgs.tra, userId: phuong._id }))!; await (await col('clientAccess')).insertOne({ _id: new ObjectId(), workspaceId: A.ws._id, projectId: px._id, contactId: con._id, orgId: A.orgs.tra, roles: ['view', 'comment', 'approve'], ...stamp() });
  const dx = await seedDeliverable(await mc(), px._id, 'Biển hiệu', 'image'); await seedVersion(await mc(), px._id, dx, 'moctra-poster-v1.jpg', 'Bản đầu.'); await seedVersion(await mc(), px._id, dx, 'moctra-poster-v2.jpg', 'Nền xanh.');
  await buildChain(mc, cc, { projectId: px._id, deliverableId: dx, version: 2 });
}
// Edge states the acceptance checklist asks for
await (await col('saasOrders')).insertOne({ _id: new ObjectId(), workspaceId: A.ws._id, code: 'CSPSEED0001', kind: 'new', plan: { code: 'studio', version: 1, name: 'Studio', features: [], limits: { seats: 10, projects: 60, storageBytes: 8 * 1024 ** 3, activeRequests: 150, clients: 100 } }, months: 1, currency: 'VND', listMinor: 449000, discountMinor: 0, amountMinor: 449000, couponCode: null, status: 'pending_verification', buyerId: an._id, buyerNote: 'Đã chuyển sáng nay (dữ liệu mẫu)', expiresAt: addDays(new Date(), 9), workspaceName: A.ws.name, revision: 0, ...stamp() });
await (await col('uploadIntents')).insertOne({ _id: new ObjectId(), workspaceId: A.ws._id, userId: an._id, actorKind: 'member', purpose: 'library', kind: 'image', provider: 'local', publicId: 'seed/failed-' + Date.now(), folder: '', maxBytes: 1e7, declared: { name: 'anh-loi.png', bytes: 1200, mime: 'image/png' }, status: 'failed', expiresAt: new Date(), error: 'Nội dung tệp không đúng định dạng đã khai báo.', policyVersion: 1, clientVisible: false, attempts: 1, ...stamp() });
await (await col('jobs')).insertOne({ _id: new ObjectId(), type: 'email.notify', payload: {}, workspaceId: A.ws._id, status: 'dead_letter', runAt: new Date(), attempt: 6, maxAttempts: 6, lockedUntil: null, leaseOwner: null, dedupeKey: 'seed-dead', lastErrorCode: 'PROVIDER_UNAVAILABLE', ...stamp() });
await recount(A.ws._id); await recount(wsB._id);
console.log('\nSeeded two studios. Local-only accounts, all with password: ' + password + '\n');
console.table([[an, 'owner · Studio Bàn Duyệt'], [thu, 'admin (finance.read) · manager ở Khung Tre'], [dang, 'member'], [phuong, 'khách: duyệt + thanh toán'], [bao, 'owner · Khung Tre Film'], [vy, 'member · Khung Tre'], [long, 'khách của Khung Tre'], [root, 'platform admin']].map(([u, r]) => ({ email: (u as typeof an).email, role: r })));
await closeDb();

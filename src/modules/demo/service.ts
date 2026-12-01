import 'server-only';
import { col, ObjectId, oid, tx } from '@/lib/db';
import { fail } from '@/lib/errors';
import { randomToken } from '@/lib/crypto';
import { buildClientCtx, buildMemberCtx, type ClientCtx, type MemberCtx } from '@/lib/context';
import type { MediaAsset, User, Workspace } from '@/lib/schema';
import { addDays, weekOf, ymd } from '@/lib/time';
import { price } from '@/lib/money';
import { parse } from '@/lib/validate';
import { createUser } from '@/modules/auth/service';
import { createWorkspace } from '@/modules/workspaces/service';
import { recount } from '@/modules/billing/entitlements';
import { addNote, createOrg, saveBrandKit, saveLead } from '@/modules/clients/service';
import { createProject, saveMilestone, saveTask, setProjectStatus, taskInput, newDeliverable, setDependencies } from '@/modules/projects/service';
import { bundled } from '@/modules/media/provider';
import { createVersion, publishVersion } from '@/modules/proofing/versions';
import { createThread, decide, reply, requestReview, setResolved, startDiscussion } from '@/modules/proofing/review';
import { saveDraft, saveService, submitRequest, transition } from '@/modules/requests/service';
import { saveChangeRequest, saveQuote, sendCr, sendQuote, decideQuote, convertQuote } from '@/modules/quotes/service';
import { confirmPayment, issueInvoice, saveInvoice } from '@/modules/invoices/service';
import { createRetainer, setRate, spendRetainer } from '@/modules/time/service';
import { purgeDemo } from '@/modules/ops/handlers';
import { stamp, track } from '@/modules/ops/events';

const op = () => 'seed_' + randomToken(9).replace(/[^\w]/g, 'x');
const fresh = () => ({ _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() }) as any;
const M = async (u: User, ws: Workspace): Promise<MemberCtx> => (await buildMemberCtx(u, (await (await col('workspaces')).findOne({ _id: ws._id }))!, fresh()))!;
const C = async (u: User, ws: Workspace): Promise<ClientCtx> => (await buildClientCtx(u, (await (await col('workspaces')).findOne({ _id: ws._id }))!, fresh()))!;

/** Registers a file from seed-assets/ as a tenant asset. Real bytes, real dimensions, real checksum. */
export async function bundledAsset(ctx: MemberCtx, file: string, o: { projectId: ObjectId; deliverableId?: ObjectId; purpose?: MediaAsset['purpose']; name?: string; clientVisible?: boolean }): Promise<MediaAsset> {
  const kind = /\.(mp4|webm)$/.test(file) ? 'video' : 'image';
  const f = (await bundled.inspect(file, kind)) ?? fail('INTERNAL', 'Thiếu tệp mẫu ' + file + '. Chạy npm run assets.');
  const a: MediaAsset = { _id: new ObjectId(), workspaceId: ctx.ws._id, provider: 'bundled', cloud: 'bundled:' + ctx.ws._id + ':' + (o.deliverableId ?? o.purpose), publicId: file, providerAssetId: f.providerAssetId, resourceType: kind, deliveryType: 'authenticated', format: f.format, mime: f.mime, bytes: f.bytes, width: f.width, height: f.height, durationMs: f.durationMs, checksum: f.checksum, ownerId: ctx.user._id, ownerKind: 'member', projectId: o.projectId, deliverableId: o.deliverableId ?? null, kind, purpose: o.purpose ?? 'deliverable', name: o.name ?? file, folder: '', tags: [], status: 'ready', isPublic: false, clientVisible: !!o.clientVisible, deletedAt: null, ...stamp() };
  await (await col('mediaAssets')).insertOne(a);
  return a;
}
export async function seedDeliverable(ctx: MemberCtx, projectId: ObjectId, title: string, kind: 'image' | 'video', o: { gate?: boolean; order?: number; dueAt?: Date } = {}) {
  const p = (await (await col('projects')).findOne({ _id: projectId }))!, d = newDeliverable(ctx, p, { title, kind, gate: !!o.gate, order: o.order ?? 0, dueAt: o.dueAt ?? null });
  await (await col('deliverables')).insertOne(d);
  return d._id;
}
export async function seedVersion(ctx: MemberCtx, projectId: ObjectId, did: ObjectId, file: string, changelog = '', resolved: ObjectId[] = [], publish = true) {
  const a = await bundledAsset(ctx, file, { projectId, deliverableId: did });
  const v = await tx((s) => createVersion(ctx, did, a, { changelog, resolvedThreadIds: resolved }, s));
  if (publish) await publishVersion(ctx, { deliverableId: String(did), number: v.number });
  return v.number;
}
export async function join(ctx: MemberCtx, orgId: ObjectId, user: User, projectIds: ObjectId[], roles: ('view' | 'comment' | 'approve')[], o: { billing?: boolean; title?: string } = {}) {
  const contact = { _id: new ObjectId(), workspaceId: ctx.ws._id, orgId, name: user.name, email: user.email, title: o.title ?? '', userId: user._id, status: 'active' as const, billing: !!o.billing, canInvite: true, ...stamp() };
  await (await col('clientContacts')).insertOne(contact);
  if (projectIds.length) await (await col('clientAccess')).insertMany(projectIds.map((projectId) => ({ _id: new ObjectId(), workspaceId: ctx.ws._id, projectId, contactId: contact._id, orgId, roles, ...stamp() })));
  return contact;
}
export const orgDoc = (name: string) => ({ name, website: '', legalName: '', taxCode: '', address: '', billingEmail: '', ownerId: null });
export async function givePlan(wsId: ObjectId, code: string, days = 30, status: 'active' | 'trialing' = 'trialing') {
  const now = new Date();
  await (await col('saasSubscriptions')).updateOne({ workspaceId: wsId }, { $set: { planCode: code, planVersion: 1, status, periodStart: addDays(now, days - 30), periodEnd: addDays(now, days), graceUntil: null, updatedAt: now } });
}
const pt = (x: number, y: number) => ({ type: 'point' as const, x, y });

/** A believable studio in the middle of real work. Everything is synthetic and goes through the domain services. */
export async function buildStudio(owner: User, designer: User | null, client: User, o: { slug: string; name: string; isDemo?: boolean; demoExpiresAt?: Date; plan?: string; days?: number }) {
  const ws = await createWorkspace(owner, { name: o.name, slug: o.slug, industry: 'design', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' }, { isDemo: o.isDemo, demoExpiresAt: o.demoExpiresAt });
  await givePlan(ws._id, o.plan ?? 'studio', o.days ?? 30);
  await (await col('workspaces')).updateOne({ _id: ws._id }, { $set: { bank: { name: 'Ngân hàng mẫu', account: '0000 1234 5678', holder: 'STUDIO MAU', note: 'Dữ liệu demo, không chuyển tiền thật' }, 'branding.welcome': 'Chào bạn. Đây là nơi bạn xem, góp ý và duyệt mọi thứ chúng tôi làm cùng nhau.', 'policies.clientCanInvite': true } });
  let ctx = await M(owner, ws);
  if (designer) { await (await col('memberships')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, userId: designer._id, role: 'member', status: 'active', grants: [], title: 'Designer', weeklyHours: 40, permVersion: 1, ...stamp() }); }
  const day = (n: number) => ymd(addDays(new Date(), n), ws.timezone);
  // Clients
  const tra = await createOrg(ctx, orgDoc('Mộc Trà')), nhip = await createOrg(ctx, orgDoc('Nhịp Collective')), nep = await createOrg(ctx, orgDoc('Nếp Cái'));
  // Project 1 — poster with a full revision round
  const p1 = await createProject(ctx, { name: 'Ra mắt Ô long sương', orgId: String(tra), dueAt: day(12), clientSummary: 'Poster ra mắt và nhận diện cho dòng trà Ô long sương, mở bán 12.12.', revisionCap: 2, gate: true });
  const p2 = await createProject(ctx, { name: 'Nhịp 2026: teaser và key visual', orgId: String(nhip), dueAt: day(6), clientSummary: 'Video teaser 8 giây và key visual cho đêm nhạc 20.12.', revisionCap: 2 });
  const p3 = await createProject(ctx, { name: 'Landing page mùa mới', orgId: String(nep), dueAt: day(25), clientSummary: 'Trang giới thiệu cho mùa gạo mới.', revisionCap: 3 });
  ctx = await M(owner, ws);
  if (designer) for (const p of [p1, p2]) await (await col('projectMembers')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, projectId: p._id, userId: designer._id, role: 'contributor', ...stamp() });
  for (const p of [p1, p2, p3]) await setProjectStatus(ctx, { id: String(p._id), status: 'active' });
  const contact = await join(ctx, tra, client, [p1._id], ['view', 'comment', 'approve'], { billing: true, title: 'Quản lý thương hiệu' });
  const c2 = await join(ctx, nhip, client, [p2._id], ['view', 'comment', 'approve'], { billing: true });
  for (const [p, t, d, done, a] of [[p1, 'Chốt brief', -8, true, false], [p1, 'Poster ra mắt', 5, false, true], [p1, 'Bàn giao tệp in', 12, false, false], [p2, 'Bản dựng nháp', -2, true, false], [p2, 'Duyệt teaser', 3, false, true], [p3, 'Wireframe', 8, false, true]] as const) {
    await saveMilestone(ctx, { id: null, projectId: String(p._id), title: t, dueAt: day(d), ownerId: null, requiresApproval: a, clientVisible: true });
    if (done) await (await col('milestones')).updateOne({ projectId: p._id, title: t }, { $set: { status: 'done', completedAt: addDays(new Date(), d) } });
  }
  let cc = await C(client, ws);
  const poster = await seedDeliverable(ctx, p1._id, 'Poster ra mắt', 'image', { gate: true, dueAt: addDays(new Date(), 5) });
  await seedVersion(ctx, p1._id, poster, 'moctra-poster-v1.jpg', 'Bản đầu tiên theo moodboard “sương sớm”.');
  const say = async (x: typeof cc | typeof ctx, did: ObjectId, n: number, anchor: any, body: string, vis: 'client' | 'internal' = 'client') => oid((await createThread(x, { deliverableId: String(did), versionNumber: n, anchor, body, visibility: vis, opKey: op() })).threadId);
  const t1 = await say(cc, poster, 1, pt(0.33, 0.1), 'Tiêu đề hơi nhỏ, đứng xa 2 mét không đọc được. Mình cần câu này nổi nhất.');
  const t2 = await say(cc, poster, 1, { type: 'rect', x: 0.2, y: 0.3, w: 0.6, h: 0.45 }, 'Tổng thể nhạt quá, trông như trà thảo mộc. Ô long nên đậm và ấm hơn.');
  const t3 = await say(cc, poster, 1, pt(0.48, 0.83), 'Hộp trà rõ rồi, giữ nguyên chữ trên hộp giúp mình nhé.');
  await reply(ctx, { threadId: String(t1), body: 'Rõ ạ. Bản sau tách hai dòng, tăng gần gấp đôi cỡ chữ.', opKey: op() });
  await say(ctx, poster, 1, pt(0.5, 0.45), 'Nội bộ: thử nền xanh đậm #1f3b2c với mặt trời vàng, hợp bảng màu logo.', 'internal');
  const cy1 = await requestReview(ctx, { deliverableId: String(poster), versionNumber: 1, reviewers: [String(contact._id)], policy: 'any', namedId: null, dueAt: null, message: 'Mong chị xem giúp hướng tổng thể.' });
  cc = await C(client, ws);
  await decide(cc, { cycleId: cy1, versionNumber: 1, decision: 'request_changes', note: 'Đúng hướng nhưng cần đậm và rõ chữ hơn.', accept: true, opKey: op() });
  await (await col('reviewCycles')).updateOne({ _id: oid(cy1) }, { $set: { createdAt: addDays(new Date(), -6), decidedAt: addDays(new Date(), -5) } });
  for (const t of [t1, t2]) await setResolved(ctx, { threadId: String(t), status: 'resolved' });
  await seedVersion(ctx, p1._id, poster, 'moctra-poster-v2.jpg', 'Nền xanh đậm, mặt trời vàng ấm.\nTiêu đề tách hai dòng, cỡ lớn gần gấp đôi.\nGiữ nguyên chữ trên hộp.', [t1, t2, t3]);
  await say(cc, poster, 2, pt(0.36, 0.33), 'Dòng “sao tay trong ngày” đang đè lên mép mặt trời, nhìn hơi vướng.');
  const t5 = await say(ctx, poster, 2, pt(0.75, 0.93), 'Nội bộ: nhớ đổi tên miền thật trước khi in.', 'internal');
  await requestReview(ctx, { deliverableId: String(poster), versionNumber: 2, reviewers: [String(contact._id)], policy: 'any', namedId: null, dueAt: day(2), message: 'Đã xử lý 3 góp ý ở v1. Chị xem lại giúp để kịp in.' });
  const logo = await seedDeliverable(ctx, p1._id, 'Bộ nhận diện rút gọn', 'image', { order: 1 });
  await seedVersion(ctx, p1._id, logo, 'moctra-logo.jpg', 'Logo, nền tối và bảng màu.');
  const cy2 = await requestReview(ctx, { deliverableId: String(logo), versionNumber: 1, reviewers: [String(contact._id)], policy: 'any', namedId: null, dueAt: null, message: '' });
  await decide(cc, { cycleId: cy2, versionNumber: 1, decision: 'approve', note: 'Đẹp, chốt bản này.', accept: true, opKey: op() });
  await (await col('reviewCycles')).updateOne({ _id: oid(cy2) }, { $set: { createdAt: addDays(new Date(), -9), decidedAt: addDays(new Date(), -8) } });
  // Project 2 — video
  const teaser = await seedDeliverable(ctx, p2._id, 'Teaser 8 giây', 'video', { dueAt: addDays(new Date(), 3) });
  await seedVersion(ctx, p2._id, teaser, 'nhip-teaser-v1.mp4', 'Bản dựng nháp.');
  await say(cc, teaser, 1, { type: 'time', tMs: 900 }, 'Chữ mở đầu vào hơi chậm, nên có ngay từ nhịp đầu tiên.');
  await say(cc, teaser, 1, { type: 'range', tMs: 2200, endMs: 4300 }, 'Đoạn ngày 20.12 muốn các cột chuyển động mạnh hơn.');
  await say(cc, teaser, 1, { type: 'frame', tMs: 5200, shape: 'rect', x: 0.2, y: 0.36, w: 0.6, h: 0.28 }, 'Tên địa điểm to lên được không?');
  await seedVersion(ctx, p2._id, teaser, 'nhip-teaser-v2.mp4', 'Tăng biên độ chuyển động, chữ lớn hơn, màu đậm hơn.');
  await requestReview(ctx, { deliverableId: String(teaser), versionNumber: 2, reviewers: [String(c2._id)], policy: 'any', namedId: null, dueAt: day(1), message: 'Bản này đã chỉnh theo 3 góp ý.' });
  const key = await seedDeliverable(ctx, p2._id, 'Key visual ngang', 'image', { order: 1 });
  await seedVersion(ctx, p2._id, key, 'nhip-key-v1.jpg', 'Bản phác.'); await seedVersion(ctx, p2._id, key, 'nhip-key-v2.jpg', 'Đậm màu, chữ lớn.', [], false);
  const web = await seedDeliverable(ctx, p3._id, 'Giao diện desktop', 'image');
  await seedVersion(ctx, p3._id, web, 'nepcai-landing.jpg', 'Bố cục lần 1, chờ kiểm tra nội bộ.', [], false);
  // Tasks
  const mk = async (p: ObjectId, title: string, x: any = {}) => saveTask(ctx, parse(taskInput, { projectId: String(p), title, ...x }));
  const a1 = await mk(p1._id, 'Chuẩn bị tệp in CMYK', { assigneeId: String(designer?._id ?? owner._id), dueAt: day(7), estimate: '3', priority: 'high', checklist: 'Bleed 3mm\nChuyển outline\nKiểm tra mực đen' });
  const a2 = await mk(p1._id, 'Xin duyệt giá nhà in', { assigneeId: String(owner._id), dueAt: day(4), estimate: '1' });
  await setDependencies(ctx, { id: a1, blockedBy: [a2] });
  const a3 = await mk(p1._id, 'Dàn lại dòng phụ đề poster', { assigneeId: String(owner._id), dueAt: day(0), estimate: '1', priority: 'urgent' });
  await mk(p2._id, 'Xuất teaser bản dọc 9:16', { assigneeId: String(designer?._id ?? owner._id), dueAt: day(5), estimate: '4', labels: 'video' });
  await mk(p2._id, 'Mua nhạc nền có giấy phép', { assigneeId: String(owner._id), dueAt: day(-1), estimate: '1', priority: 'high' });
  await mk(p3._id, 'Viết nội dung trang', { dueAt: day(9), estimate: '5' });
  await (await col('tasks')).updateOne({ _id: oid(a3) }, { $set: { status: 'doing' } });
  await (await col('tasks')).insertOne({ ...(await (await col('tasks')).findOne({ _id: oid(a2) }))!, _id: new ObjectId(), title: 'Moodboard 2 hướng', status: 'done', completedAt: addDays(new Date(), -7), blockedBy: [], order: 5 });
  // CRM extras
  await addNote(ctx, { orgId: String(tra), body: 'Chị Phương thích xem bản in thử trước khi chốt. Luôn chừa 2 ngày.' });
  await saveBrandKit(ctx, { orgId: String(tra), colors: ['Xanh đồi #1f3b2c', 'Vàng nắng #d9a441', 'Nâu đất #8c4a24'], fonts: ['Bricolage Grotesque', 'Be Vietnam Pro'], guideline: 'Logo luôn cách mép tối thiểu bằng chiều cao chữ M.', assetIds: [] });
  await saveLead(ctx, { id: null, name: 'Anh Khôi', company: 'Xưởng gốm Đất Nung', email: '', phone: '', stage: 'qualified', source: 'Bạn giới thiệu', nextAction: 'Gửi báo giá nhận diện', nextAt: day(2), brief: 'Cần bộ nhận diện cho cửa hàng mới.', consent: true });
  await startDiscussion(cc, { projectId: String(p1._id), title: 'Lịch in poster', body: 'Bên mình cần 200 bản trước ngày 10. Studio chốt giúp ngày gửi tệp nhé.', visibility: 'client', opKey: op() });
  await saveService(ctx, { id: null, name: 'Poster sự kiện', description: 'Một poster dọc, kèm bản đăng mạng xã hội.', outputs: ['Tệp in CMYK', 'Bản 1080×1350'], slaDays: 7, price: '6.000.000', showPrice: true, conditions: 'Gồm 2 vòng sửa.', formTemplateId: null, active: true, creditCost: 0 });
  // Requests
  const req = async (title: string, goal: string) => { const id = await saveDraft(cc, { id: null, opKey: op(), orgId: String(tra), serviceId: null, title, answers: { goal, audience: 'Khách quen của cửa hàng', size: '1080×1350' }, attachments: [] }); await submitRequest(cc, { id }); return id; };
  await req('Bộ ảnh đăng mạng xã hội tuần ra mắt', 'Nhắc khách về ngày mở bán 12.12.');
  const r2 = await req('Thẻ quà tặng kèm hộp trà', 'Khách mua từ 2 hộp được tặng thẻ.');
  await transition(ctx, { id: r2, to: 'needs_info', reason: 'Cho studio xin kích thước thẻ và số lượng in.', override: false });
  // Money
  const line = (description: string, unit: string) => ({ description, qty: '1', unit });
  const q = await saveQuote(ctx, { id: null, orgId: String(tra), title: 'Gói ra mắt Ô long sương', scope: 'Poster, nhận diện rút gọn, tệp in.', timeline: '3 tuần', terms: 'Gồm 2 vòng sửa mỗi sản phẩm. Phát sinh báo giá riêng.', revisionCap: 2, validUntil: day(20), schedule: [{ label: 'Đặt cọc', percent: '40', dueDays: 3 }, { label: 'Khi duyệt', percent: '60', dueDays: 14 }], lines: [line('Poster ra mắt', '8.000.000'), line('Nhận diện rút gọn', '7.000.000')], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' });
  await sendQuote(ctx, { id: q });
  await decideQuote(cc, { id: q, accept: true, confirm: true, note: 'Đồng ý triển khai.', opKey: op() });
  const q2 = await saveQuote(ctx, { id: null, orgId: String(nhip), title: 'Bộ ấn phẩm tại sự kiện', scope: 'Vé, vòng tay, banner.', timeline: '10 ngày', terms: 'Giá chưa gồm in.', revisionCap: 1, validUntil: day(9), schedule: [{ label: 'Toàn bộ', percent: '100', dueDays: 7 }], lines: [line('Thiết kế vé và vòng tay', '4.500.000'), line('Banner sân khấu', '3.200.000')], discountType: 'percent', discountValue: '5', taxPercent: '0', currency: 'VND' });
  await sendQuote(ctx, { id: q2 });
  const pr = (d: string, n: number) => price({ lines: [{ description: d, qtyMilli: 1000, unitMinor: n }], discount: { type: 'none', value: 0 }, taxBp: 0, currency: 'VND' });
  const inv = await saveInvoice(ctx, { id: null, orgId: String(tra), projectId: String(p1._id), title: 'Gói ra mắt · đợt 1', dueAt: day(6), notes: '' }, pr('Poster và nhận diện', 15_000_000));
  await issueInvoice(ctx, { id: inv });
  await confirmPayment(ctx, { paymentId: null, invoiceId: inv, amount: '6000000', receivedAt: day(-3), bankRef: 'DEMO' + randomToken(5), reason: '', method: 'bank_transfer', opKey: op() });
  const inv2 = await saveInvoice(ctx, { id: null, orgId: String(nhip), projectId: String(p2._id), title: 'Teaser · đặt cọc', dueAt: day(-4), notes: '' }, pr('Đặt cọc 50%', 5_500_000));
  await issueInvoice(ctx, { id: inv2 });
  const cr = await saveChangeRequest(ctx, { id: null, projectId: String(p1._id), deliverableId: String(poster), title: 'Thêm phiên bản poster ngang cho màn hình cửa hàng', description: 'Dàn lại bố cục ngang 1920×1080, ngoài phạm vi báo giá ban đầu.', amount: '2.500.000', deadlineDays: 2, extraRevisions: 1, startPolicy: 'on_accept' });
  await sendCr(ctx, { id: cr });
  // Time
  await setRate(ctx, { userId: String(owner._id), bill: '350000', cost: '180000' });
  if (designer) await setRate(ctx, { userId: String(designer._id), bill: '300000', cost: '130000' });
  await (await col('rateCards')).updateMany({ workspaceId: ws._id }, { $set: { from: addDays(new Date(), -60) } });
  const rows = [[p1, -9, 180], [p1, -6, 240], [p1, -5, 150], [p2, -4, 210], [p2, -3, 120], [p1, -1, 95]] as const;
  await (await col('timeEntries')).insertMany(rows.map(([p, d, m], k) => { const who = designer && k % 2 ? designer : owner, st = new Date(addDays(new Date(), d).setUTCHours(2, 0, 0, 0)); return { _id: new ObjectId(), workspaceId: ws._id, userId: who._id, projectId: p._id, taskId: null, startedAt: st, endedAt: new Date(+st + m * 60_000), minutes: m, note: 'Thiết kế', billable: true, billRateMinor: who === owner ? 350000 : 300000, costRateMinor: who === owner ? 180000 : 130000, currency: 'VND', status: 'open' as const, invoiceId: null, week: weekOf(st, ws.timezone), history: [], retainerId: null, deletedAt: null, ...stamp() }; }));
  await (await col('projects')).updateOne({ _id: p1._id }, { $set: { budgetMinutes: 1500 } });
  await createRetainer(ctx, { orgId: String(nhip), projectId: null, name: 'Retainer mạng xã hội', unit: 'minute', quota: '20', rolloverCap: '5', allowNegative: false, start: day(-10), opKey: op() });
  const rt = (await (await col('retainers')).findOne({ workspaceId: ws._id }))!;
  await spendRetainer(ctx, { retainerId: String(rt._id), amount: 440, note: 'Bài đăng tuần 1', opKey: op() });
  if (o.isDemo) { const { buildChain } = await import('./chain'); await buildChain(() => M(owner, ws), () => C(client, ws), { projectId: p1._id, deliverableId: poster, version: 2 }); }
  await (await col('workspaces')).updateOne({ _id: ws._id }, { $set: { 'onboarding.dismissed': !!o.isDemo } });
  await recount(ws._id);
  void t5; void convertQuote;
  return { ws: (await (await col('workspaces')).findOne({ _id: ws._id }))!, projects: { p1, p2, p3 }, orgs: { tra, nhip, nep }, deliverables: { poster, logo, teaser, key, web } };
}
const DEMO_TTL = 4 * 3_600_000;
export async function startDemo(as: 'studio' | 'client', current: User | null): Promise<{ user: User; href: string }> {
  const U = await col('users');
  if (current?.isDemo) {
    // Already inside a demo: switch hats in the same workspace.
    const m = await (await col('memberships')).findOne({ userId: current._id }), c = await (await col('clientContacts')).findOne({ userId: current._id });
    const wsId = m?.workspaceId ?? c?.workspaceId, ws = wsId && (await (await col('workspaces')).findOne({ _id: wsId, isDemo: true, demoExpiresAt: { $gt: new Date() } }));
    if (ws) {
      const id = as === 'studio' ? ws.ownerId : (await (await col('clientContacts')).findOne({ workspaceId: ws._id, status: 'active' }))?.userId;
      const user = id && (await U.findOne({ _id: id, isDemo: true }));
      if (user) return { user, href: (as === 'studio' ? '/w/' : '/p/') + ws.slug };
    }
  }
  const live = await (await col('workspaces')).countDocuments({ isDemo: true });
  if (live > 60) fail('RATE_LIMITED', 'Đang có nhiều người xem demo. Thử lại sau ít phút.');
  const k = randomToken(5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
  const mk = (name: string, r: string) => createUser({ email: r + '-' + k + '@demo.invalid', name, verified: true, isDemo: true });
  const owner = await mk('Minh An (demo)', 'owner'), designer = await mk('Hải Đăng (demo)', 'designer'), client = await mk('Lan Phương (demo)', 'client');
  const { ws } = await buildStudio(owner, designer, client, { slug: 'demo-' + k, name: 'Studio Bàn Duyệt', isDemo: true, demoExpiresAt: new Date(Date.now() + DEMO_TTL) });
  // Demo notifications stay in-app; nothing is queued for delivery.
  await (await col('jobs')).deleteMany({ workspaceId: ws._id, type: { $in: ['email.notify', 'webhook.deliver'] } });
  await track('demo_started', { props: { as } });
  return { user: as === 'studio' ? owner : client, href: (as === 'studio' ? '/w/' : '/p/') + ws.slug };
}
export async function resetDemo(current: User) {
  if (!current.isDemo) fail('FORBIDDEN');
  const m = await (await col('memberships')).findOne({ userId: current._id }), c = await (await col('clientContacts')).findOne({ userId: current._id });
  const id = m?.workspaceId ?? c?.workspaceId;
  if (id) await purgeDemo(id);
}

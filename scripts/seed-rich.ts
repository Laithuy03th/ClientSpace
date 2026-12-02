/**
 * A full, living dataset: “Mộc Xanh Studio” with four months of work, plus a second studio that shares one person.
 * Additive: never drops anything, refuses to run twice, refuses production. Everything goes through the domain services,
 * so every rule, counter, ledger and evidence record is real. People, brands, money and media are synthetic.
 *
 *   npm run db:rich                     into the database of .env (local or the dev cluster)
 *   SEED_PASSWORD=… npm run db:rich     choose the shared password; otherwise a random one is printed once
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

// Work in the past: the whole process sees a shifted clock, so ids, evidence, activity and reports agree with each other.
const RealDate = Date; let shift = 0;
class ShiftedDate extends RealDate { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } }
globalThis.Date = ShiftedDate as DateConstructor;
const H = 3_600_000, DAY = 24 * H;
/** Moves the clock to `days` from today, at `hour` o'clock in Vietnam. */
const at = (days: number, hour = 9, min = 0) => { const d = new RealDate(RealDate.now() + days * DAY); d.setUTCHours(hour - 7, min, 0, 0); shift = Math.min(0, +d - RealDate.now()); };
const now0 = () => { shift = 0; };

const { closeDb, col, db, ObjectId, oid } = await import('../src/lib/db');
const { env } = await import('../src/lib/env');
(env() as { EMAIL_PROVIDER: string }).EMAIL_PROVIDER = 'none';
if (env().APP_ENV === 'production') { console.error('Refused: APP_ENV=production.'); process.exit(1); }
const { migrate } = await import('../src/lib/migrations');
const { createUser, hashPassword } = await import('../src/modules/auth/service');
const D = await import('../src/modules/demo/service');
const WS = await import('../src/modules/workspaces/service');
const { buildClientCtx, buildMemberCtx } = await import('../src/lib/context');
const CL = await import('../src/modules/clients/service');
const PJ = await import('../src/modules/projects/service');
const RV = await import('../src/modules/proofing/review');
const RQ = await import('../src/modules/requests/service');
const QT = await import('../src/modules/quotes/service');
const IV = await import('../src/modules/invoices/service');
const TM = await import('../src/modules/time/service');
const AD = await import('../src/modules/admin/service');
const SH = await import('../src/modules/growth/showcase');
const IN = await import('../src/modules/ops/integrations');
const { parse } = await import('../src/lib/validate');
const { price } = await import('../src/lib/money');
const { weekOf, ymd, addDays } = await import('../src/lib/time');
const { recount } = await import('../src/modules/billing/entitlements');
const { stamp } = await import('../src/modules/ops/events');
type Id = InstanceType<typeof ObjectId>;

const d = await db();
await migrate(d, { log: console.log });
if (await (await col('workspaces')).findOne({ slug: 'moc-xanh' })) { console.log('Already there: workspace moc-xanh. Nothing changed.'); await closeDb(); process.exit(0); }
const password = process.env.SEED_PASSWORD || 'Moc-' + randomBytes(9).toString('base64url'), passwordHash = await hashPassword(password);
const op = () => 'rich_' + randomBytes(8).toString('hex');
const t0 = RealDate.now(), step = (s: string) => console.log(String(Math.round((RealDate.now() - t0) / 1000)).padStart(4) + 's  ' + s);

// ── People ──────────────────────────────────────────────────────────────────
at(-125);
const person = (email: string, name: string, platformRoles: any[] = []) => createUser({ email: email + '@mocxanh.test', name, verified: true, passwordHash, consent: true, platformRoles });
const moc = await person('chu', 'Nguyễn Thanh Mộc'), vy = await person('quantri', 'Trần Hạ Vy'), khoi = await person('quanly', 'Lê Minh Khôi'), nhien = await person('thietke', 'Phạm An Nhiên'), huy = await person('dungphim', 'Đỗ Gia Huy'), chau = await person('laptrinh', 'Vũ Bảo Châu'), cuc = await person('ketoan', 'Hoàng Thu Cúc');
const chi = await person('khach', 'Bùi Lan Chi'), tam = await person('gopy', 'Ngô Thiện Tâm'), yen = await person('xem', 'Đặng Hải Yến'), son = await person('khach2', 'Trịnh Hoàng Sơn'), dao = await person('khach3', 'Mai Anh Đào');
const root = await person('nentang', 'Quản trị nền tảng', ['admin']), fin = await person('taichinh', 'Tài chính nền tảng', ['finance']), sup = await person('hotro', 'Hỗ trợ nền tảng', ['support']);
const truc = await person('chukhungtruc', 'Lý Quốc Trúc');
const team = [moc, vy, khoi, nhien, huy, chau, cuc], clients = [chi, tam, yen, son, dao], all = [...team, ...clients, root, fin, sup, truc];
// Nothing is ever mailed to synthetic people, whatever the mail settings are later.
await (await col('emailSuppressions')).bulkWrite(all.map((u) => ({ updateOne: { filter: { _id: u.email }, update: { $setOnInsert: { reason: 'synthetic seed account', createdAt: new Date() } }, upsert: true } })));

// ── The studio ──────────────────────────────────────────────────────────────
at(-120);
const ws = await WS.createWorkspace(moc, { name: 'Mộc Xanh Studio', slug: 'moc-xanh', industry: 'design', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' });
await D.givePlan(ws._id, 'agency', 300); // trialing: an active plan needs a confirmed order, and seeds never invent payments
const fresh = () => ({ _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() }) as any;
const M = async (u: typeof moc, w = ws) => (await buildMemberCtx(u, (await (await col('workspaces')).findOne({ _id: w._id }))!, fresh()))!;
const C = async (u: typeof moc, w = ws) => (await buildClientCtx(u, (await (await col('workspaces')).findOne({ _id: w._id }))!, fresh()))!;
let O = await M(moc);
await WS.saveCustomRole(O, { id: null, name: 'Kế toán', base: 'member', grants: ['finance.read', 'finance.write', 'finance.verify', 'report.read', 'time.approve', 'client.manage', 'export.run'] });
const roleKT = (await (await col('customRoles')).findOne({ workspaceId: ws._id, name: 'Kế toán' }))!;
for (const [u, role, title, hours, customRoleId] of [[vy, 'admin', 'Điều hành', 40, null], [khoi, 'manager', 'Quản lý dự án', 40, null], [nhien, 'member', 'Thiết kế', 40, null], [huy, 'member', 'Dựng phim', 32, null], [chau, 'member', 'Giao diện web', 24, null], [cuc, 'member', 'Kế toán', 20, roleKT._id]] as const)
  await (await col('memberships')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, userId: u._id, role, status: 'active', grants: [], title, weeklyHours: hours, customRoleId, permVersion: 1, ...stamp() } as any);
await (await col('workspaces')).updateOne({ _id: ws._id }, { $set: { bank: { name: 'Ngân hàng mẫu', account: '0000 8888 6666', holder: 'MOC XANH STUDIO', note: 'Dữ liệu tổng hợp, không chuyển tiền thật' }, 'policies.clientCanInvite': true, 'policies.maxActiveRequests': 5 } });
O = await M(moc);
await WS.saveGroup(O, { id: null, name: 'Nhóm hình', leadUserId: String(nhien._id), memberIds: [String(nhien._id), String(chau._id)], visibility: 'all' } as any);
await WS.saveGroup(O, { id: null, name: 'Nhóm phim', leadUserId: String(huy._id), memberIds: [String(huy._id), String(khoi._id)], visibility: 'all' } as any);
// Logo and faces
const bundled = async (file: string, purpose: 'logo' | 'avatar', owner = moc) => { const a = await D.bundledAsset(await M(moc), file, { projectId: null as any, purpose: purpose as any, name: file }); await (await col('mediaAssets')).updateOne({ _id: a._id }, { $set: { isPublic: true, ownerId: owner._id, projectId: null, cloud: 'bundled:' + ws._id + ':' + purpose + ':' + file } }); return a; };
const logo = await bundled('mocxanh-logo.jpg', 'logo');
await WS.updateBranding(O, { portalName: 'Mộc Xanh Studio', accent: '#0b7a45', welcome: 'Chào bạn. Mọi bản thiết kế, góp ý và lời duyệt của dự án đều ở đây, đúng chỗ và đúng phiên bản.', hideBranding: false, logoAssetId: String(logo._id) });
for (const [i, u] of [moc, vy, khoi, nhien, huy, chau, cuc, chi, tam, yen, son, dao].entries()) { const a = await bundled('avatar-' + String(i + 1).padStart(2, '0') + '.jpg', 'avatar', u); await (await col('users')).updateOne({ _id: u._id }, { $set: { avatarAssetId: a._id } }); }
step('people, roles, branding');

// ── Clients ─────────────────────────────────────────────────────────────────
const org = async (name: string, x: object = {}) => CL.createOrg(O, { ...D.orgDoc(name), ...x } as any);
const oR = await org('Rừng Mây Resort', { website: 'https://rungmay.example', legalName: 'Công ty Rừng Mây (mẫu)', address: 'Đồi Thông, vùng cao', billingEmail: 'ketoan@rungmay.example' }), oL = await org('Lá Non Skincare', { website: 'https://lanon.example' }), oP = await org('Phố Cà'), oT = await org('Trăng Rằm Bakery'), oN = await org('Nhà Mộc Nội thất', { website: 'https://nhamoc.example' }), oG = await org('Gốm Thổ'), oX = await org('Xe Đạp Xanh'), oS = await org('Hãng phim Sông Mây'), oM = await org('Mầm Xanh Preschool'), oB = await org('Bến Gió Hostel');
for (const [o, colors, fonts, guideline] of [[oR, ['Lá thông #14563a', 'Sương sớm #dff0e2', 'Nắng đồi #ffb84d'], ['Bricolage Grotesque', 'Be Vietnam Pro'], 'Luôn chừa khoảng trời tối thiểu một phần ba khổ.'], [oL, ['Rau má #5fa454', 'Non #cfe9c3', 'Vàng nhạt #d9b25f'], ['Bricolage Grotesque'], 'Không đặt chữ trên lá.'], [oP, ['Cà phê #3b2a1c', 'Lá dứa #17412c', 'Đèn phố #ffe7b3'], ['Be Vietnam Pro'], 'Giá luôn canh phải, số không có chấm thập phân.'], [oN, ['Gỗ sồi #c98f52', 'Rừng #14412c'], ['Bricolage Grotesque'], 'Ảnh sản phẩm nền phẳng, không đổ bóng giả.'], [oM, ['Mầm #8cc152', 'Vườn #14563a', 'Nắng #ffd166'], ['Bricolage Grotesque'], 'Góc bo lớn, không có cạnh nhọn.']] as const) await CL.saveBrandKit(O, { orgId: String(o), colors: [...colors], fonts: [...fonts], guideline, assetIds: [] });
for (const [o, body] of [[oR, 'Chị Chi thích xem bản in thử, luôn chừa 2 ngày trước hạn in.'], [oR, 'Anh Tâm góp ý kỹ về chữ, nên gửi kèm bảng cỡ chữ.'], [oL, 'Hay đổi câu chữ phút cuối, nhắc chốt nội dung trước khi dàn.'], [oP, 'Thanh toán đúng hẹn, thích gọi điện hơn nhắn tin.'], [oN, 'Cần ảnh xưởng thật, đã hẹn chụp tháng tới.'], [oS, 'Duyệt qua hai cấp: đạo diễn rồi nhà sản xuất.']] as const) await CL.addNote(O, { orgId: String(o), body });
at(-118);
for (const s of [['Nhận diện thương hiệu', 'Logo, màu, chữ và 6 ứng dụng.', ['Tệp logo vector', 'Sổ tay nhận diện'], 21, '28.000.000', 'Gồm 2 vòng sửa.'], ['Poster hoặc key visual', 'Một hình chính, hai khổ.', ['Tệp in CMYK', 'Bản 1080×1350'], 7, '8.000.000', 'Gồm 2 vòng sửa.'], ['Phim ngắn 30 giây', 'Kịch bản, dựng, chỉnh màu.', ['Bản 16:9', 'Bản 9:16'], 18, '24.000.000', 'Chưa gồm nhạc bản quyền.'], ['Trang giới thiệu', 'Wireframe, giao diện, bàn giao.', ['Figma', 'Bộ ảnh'], 20, '22.000.000', 'Gồm 3 vòng sửa.'], ['Bộ bài mạng xã hội', '12 bài theo một hệ.', ['12 ảnh vuông'], 10, '9.600.000', 'Gồm 1 vòng sửa.']] as const) await RQ.saveService(O, { id: null, name: s[0], description: s[1], outputs: [...s[2]], slaDays: s[3], price: s[4], showPrice: true, conditions: s[5], formTemplateId: null, active: true, creditCost: 0 } as any);
for (const r of [['Nhắc nhóm khi khách yêu cầu sửa', 'review.changes_requested', 'notify_team', 'Khách vừa yêu cầu sửa, xem góp ý ngay.'], ['Báo chủ studio khi có yêu cầu mới', 'request.submitted', 'notify_owner', 'Có yêu cầu mới từ khách.']] as const) await IN.saveRule(O, { name: r[0], event: r[1], contains: '', actorKind: '', action: r[2], text: r[3] } as any);
for (const [u, bill, cost] of [[moc, '500000', '220000'], [khoi, '380000', '170000'], [nhien, '320000', '140000'], [huy, '340000', '150000'], [chau, '360000', '160000']] as const) await TM.setRate(O, { userId: String(u._id), bill, cost });
step('clients, services, rates');

// ── Projects ────────────────────────────────────────────────────────────────
interface Proj { id: Id; org: Id; contacts: { c: any; u: typeof moc }[] }
const iso = (n: number) => ymd(new RealDate(RealDate.now() + n * DAY), 'Asia/Ho_Chi_Minh');
async function project(o: { name: string; org: Id; start: number; due: number; summary: string; staff: (typeof moc)[]; lead?: typeof moc; contacts?: [typeof moc, ('view' | 'comment' | 'approve')[], boolean][]; milestones: [string, number, boolean][]; budget?: number; cap?: number; gate?: boolean; status?: 'active' | 'planned' }): Promise<Proj> {
  at(o.start);
  let x = await M(moc);
  const p = await PJ.createProject(x, { name: o.name, orgId: String(o.org), startAt: iso(o.start), dueAt: iso(o.due), clientSummary: o.summary, revisionCap: o.cap ?? 2, gate: !!o.gate } as any);
  x = await M(moc);
  if (o.lead) { await PJ.setProjectMember(x, { projectId: String(p._id), userId: String(o.lead._id), role: 'manager' }); }
  for (const u of o.staff) await PJ.setProjectMember(x, { projectId: String(p._id), userId: String(u._id), role: 'contributor' });
  if (o.status !== 'planned') await PJ.setProjectStatus(await M(moc), { id: String(p._id), status: 'active' });
  const contacts: Proj['contacts'] = [];
  for (const [u, roles, billing] of o.contacts ?? []) {
    const has = await (await col('clientContacts')).findOne({ workspaceId: ws._id, orgId: o.org, userId: u._id });
    if (has) { await (await col('clientAccess')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, projectId: p._id, contactId: has._id, orgId: o.org, roles, ...stamp() } as any); contacts.push({ c: has, u }); }
    else contacts.push({ c: await D.join(x, o.org, u, [p._id], roles, { billing, title: billing ? 'Quản lý thương hiệu' : roles.includes('comment') ? 'Nội dung' : 'Theo dõi' }), u });
  }
  for (const [t, day, ok] of o.milestones) { await PJ.saveMilestone(x, { id: null, projectId: String(p._id), title: t, dueAt: iso(day), ownerId: null, requiresApproval: ok, clientVisible: true }); if (day < 0) await (await col('milestones')).updateOne({ projectId: p._id, title: t }, { $set: { status: 'done', completedAt: new RealDate(RealDate.now() + day * DAY) } }); }
  if (o.budget) await (await col('projects')).updateOne({ _id: p._id }, { $set: { budgetMinutes: o.budget * 60 } });
  return { id: p._id, org: o.org, contacts };
}
async function task(p: Proj, title: string, o: { who?: typeof moc; from: number; due: number; est?: number; prio?: string; status?: 'todo' | 'doing' | 'review' | 'done'; labels?: string; list?: string }) {
  const x = await M(moc), id = await PJ.saveTask(x, parse(PJ.taskInput, { projectId: String(p.id), title, assigneeId: o.who ? String(o.who._id) : '', startAt: iso(o.from), dueAt: iso(o.due), estimate: o.est ? String(o.est) : '', priority: o.prio ?? 'normal', labels: o.labels ?? '', checklist: o.list ?? '' }));
  if (o.status && o.status !== 'todo') await (await col('tasks')).updateOne({ _id: oid(id) }, { $set: { status: o.status, ...(o.status === 'done' ? { completedAt: new Date() } : {}) } });
  return id;
}
const say = async (who: any, did: Id, n: number, anchor: any, body: string, vis: 'client' | 'internal' = 'client') => oid((await RV.createThread(who, { deliverableId: String(did), versionNumber: n, anchor, body, visibility: vis, opKey: op() })).threadId);
const pt = (x: number, y: number) => ({ type: 'point' as const, x, y }), box = (x: number, y: number, w: number, h: number) => ({ type: 'rect' as const, x, y, w, h }), tm = (s: number) => ({ type: 'time' as const, tMs: s * 1000 }), span = (a: number, b: number) => ({ type: 'range' as const, tMs: a * 1000, endMs: b * 1000 });
const review = async (did: Id, n: number, people: any[], o: { due?: number; msg?: string; policy?: 'any' | 'all' } = {}) => RV.requestReview(await M(moc), { deliverableId: String(did), versionNumber: n, reviewers: people.map((x) => String(x._id)), policy: o.policy ?? 'any', namedId: null, dueAt: o.due == null ? null : iso(o.due), message: o.msg ?? '' } as any);
const decide = async (u: typeof moc, cycleId: string, n: number, decision: 'approve' | 'request_changes', note: string) => RV.decide(await C(u), { cycleId, versionNumber: n, decision, note, accept: true, opKey: op() });
const resolve = async (ids: Id[]) => { const x = await M(moc); for (const t of ids) await RV.setResolved(x, { threadId: String(t), status: 'resolved' }); };
const art = (p: Proj, title: string, kind: 'image' | 'video', o: object = {}) => M(moc).then((x) => D.seedDeliverable(x, p.id, title, kind, o));
const ver = async (p: Proj, did: Id, file: string, log: string, done: Id[] = [], pub = true) => D.seedVersion(await M(moc), p.id, did, file, log, done, pub);
const full: ('view' | 'comment' | 'approve')[] = ['view', 'comment', 'approve'];

// 1 · Rừng Mây, the busiest one
const p1 = await project({ name: 'Rừng Mây: mùa khai trương', org: oR, start: -38, due: 16, summary: 'Poster, tờ gấp và phim giới thiệu cho ngày mở cửa 20.01.', lead: khoi, staff: [nhien, huy], contacts: [[chi, full, true], [tam, ['view', 'comment'], false], [yen, ['view'], false]], milestones: [['Chốt ý tưởng', -30, false], ['Duyệt poster', 4, true], ['Duyệt phim', 9, true], ['Bàn giao', 16, false]], budget: 120, gate: true });
const cChi = p1.contacts[0].c;
at(-27); const poster = await art(p1, 'Poster khai trương', 'image', { gate: true, dueAt: new RealDate(RealDate.now() + 4 * DAY) }); await ver(p1, poster, 'rungmay-poster-v1.jpg', 'Hướng sương sớm, nhiều khoảng trời.');
at(-26, 14); const a1 = await say(await C(chi), poster, 1, pt(0.35, 0.1), 'Tên khu nghỉ nhỏ quá, đứng bên đường không đọc được.'), a2 = await say(await C(tam), poster, 1, box(0.1, 0.36, 0.8, 0.3), 'Cả vùng núi hơi nhạt, chị muốn thấy rừng rõ hơn.'); await say(await M(khoi), poster, 1, pt(0.5, 0.42), 'Nội bộ: thử bản đêm có đom đóm, nhấn thương hiệu ban đêm.', 'internal');
at(-25, 10); await RV.reply(await M(nhien), { threadId: String(a1), body: 'Em tăng gấp rưỡi và tách hai dòng ạ.', opKey: op() });
at(-25, 11); const y1 = await review(poster, 1, [cChi], { msg: 'Nhờ chị xem hướng tổng thể.' }); at(-23, 16); await decide(chi, y1, 1, 'request_changes', 'Đúng tinh thần nhưng cần đậm hơn và chữ lớn hơn.'); await resolve([a1, a2]);
at(-18); await ver(p1, poster, 'rungmay-poster-v2.jpg', 'Bản đêm: trăng lớn, đom đóm.\nChữ tách hai dòng.', [a1, a2]);
at(-17, 15); const a3 = await say(await C(chi), poster, 2, pt(0.36, 0.33), 'Dòng “đi bằng chân trần” đang chạm vào mặt trăng.'), a4 = await say(await C(tam), poster, 2, pt(0.62, 0.4), 'Bản đêm đẹp nhưng khách sẽ tưởng là lễ hội. Thử ban ngày có nắng?'); const y2 = await review(poster, 2, [cChi]); at(-14, 9); await decide(chi, y2, 2, 'request_changes', 'Giữ bố cục này nhưng chuyển sang nắng sớm.'); await resolve([a3, a4]);
at(-3); await ver(p1, poster, 'rungmay-poster-v3.jpg', 'Nắng sớm, mặt trời cam.\nChữ không còn chạm mặt trời.', [a3, a4]); at(-2, 14); await say(await C(tam), poster, 3, pt(0.5, 0.95), 'Dòng địa chỉ dưới cùng hơi sát mép, in có bị cắt không?'); await say(await M(khoi), poster, 3, pt(0.74, 0.46), 'Nội bộ: kiểm tra mực cam khi in offset.', 'internal'); await review(poster, 3, [cChi], { due: 2, msg: 'Đã xử lý toàn bộ góp ý v2. Mong chị chốt để kịp in.' });
at(-20); const gap = await art(p1, 'Tờ gấp ba', 'image', { order: 1 }); await ver(p1, gap, 'rungmay-brochure.jpg', 'Ba mặt: ngủ, ăn, đi.'); at(-19); const y3 = await review(gap, 1, [cChi]); at(-17, 10); await decide(chi, y3, 1, 'approve', 'Rất thích, chốt bản này.');
at(-12); const film1 = await art(p1, 'Phim giới thiệu 9 giây', 'video', { order: 2, dueAt: new RealDate(RealDate.now() + 9 * DAY) }); await ver(p1, film1, 'rungmay-film-v1.mp4', 'Bản dựng nháp, tông sương.'); at(-11, 20); const b1 = await say(await C(chi), film1, 1, tm(1.2), 'Tên xuất hiện hơi muộn.'), b2 = await say(await C(tam), film1, 1, span(3.4, 5.8), 'Đoạn này chữ chìm vào rừng, thêm nền tối.'), b3 = await say(await C(chi), film1, 1, { type: 'frame', tMs: 7000, shape: 'rect', x: 0.3, y: 0.78, w: 0.4, h: 0.16 }, 'Ghi rõ “Mở cửa 20.01”.'); const y4 = await review(film1, 1, [cChi]); at(-9); await decide(chi, y4, 1, 'request_changes', 'Ba ý đã ghim trong video.'); await resolve([b1, b2, b3]);
at(-1, 11); await ver(p1, film1, 'rungmay-film-v2.mp4', 'Nắng ấm, tên vào sớm, thêm dòng mở cửa.', [b1, b2, b3]); await review(film1, 2, [cChi], { due: 5 });
at(-30); for (const [t, w, f, du, e, st, pr] of [['Bảng ý tưởng ba hướng', nhien, -36, -30, 8, 'done', 'normal'], ['Vẽ rừng nhiều lớp', nhien, -29, -24, 14, 'done', 'high'], ['Chỉnh màu in thử', nhien, -2, 2, 4, 'doing', 'high'], ['Chuẩn bị tệp in CMYK', nhien, 3, 7, 3, 'todo', 'normal'], ['Dựng phim v2', huy, -8, -1, 12, 'done', 'normal'], ['Xuất bản dọc 9:16', huy, 4, 9, 4, 'todo', 'normal'], ['Xin giá nhà in', khoi, -3, 0, 1, 'doing', 'urgent'], ['Soạn chú thích ảnh', khoi, -6, -1, 2, 'todo', 'high']] as const) await task(p1, t, { who: w, from: f, due: du, est: e, status: st, prio: pr, list: t.includes('CMYK') ? 'Bleed 3mm\nChuyển outline\nKiểm mực đen' : '' });
at(-8, 15); await RV.startDiscussion(await C(chi), { projectId: String(p1.id), title: 'Lịch in poster', body: 'Bên mình cần 300 bản trước 18.01, studio gửi tệp ngày nào?', visibility: 'client', opKey: op() } as any); const dsc = (await (await col('threads')).findOne({ projectId: p1.id, scope: 'project' }))!; at(-8, 17); await RV.reply(await M(khoi), { threadId: String(dsc._id), body: 'Dạ ngày 08.01 nếu poster duyệt trong tuần này ạ.', opKey: op() });
step('project 1');

// 2 · Lá Non
const p2 = await project({ name: 'Lá Non: bao bì và ra mắt', org: oL, start: -52, due: 8, summary: 'Bao bì ba sản phẩm, bài đăng và reel ra mắt.', lead: khoi, staff: [nhien, huy], contacts: [[dao, full, true]], milestones: [['Chốt hướng bao bì', -35, true], ['Bài đăng', 3, true], ['Ra mắt', 8, false]], budget: 90 });
const cDao = p2.contacts[0].c;
at(-44); const pack = await art(p2, 'Bao bì bộ ba', 'image'); await ver(p2, pack, 'lanon-pack-v1.jpg', 'Trắng, chữ xanh.'); at(-43, 20); const e1 = await say(await C(dao), pack, 1, box(0.2, 0.3, 0.6, 0.5), 'Trắng quá giống thuốc, em muốn cảm giác vườn.'), e2 = await say(await C(dao), pack, 1, pt(0.5, 0.24), 'Nắp đổi sang vàng nhạt nhé.'); const z1 = await review(pack, 1, [cDao]); at(-41); await decide(dao, z1, 1, 'request_changes', 'Chai xanh, lá rõ hơn.'); await resolve([e1, e2]); at(-35); await ver(p2, pack, 'lanon-pack-v2.jpg', 'Chai xanh đậm, nắp vàng nhạt, lá lớn.', [e1, e2]); const z2 = await review(pack, 2, [cDao]); at(-33, 10); await decide(dao, z2, 2, 'approve', 'Quá đẹp, cảm ơn cả nhóm.');
at(-6); const soc = await art(p2, 'Bộ bài đăng tuần 1', 'image', { order: 1, dueAt: new RealDate(RealDate.now() + 3 * DAY) }); await ver(p2, soc, 'lanon-social.jpg', 'Ba ô một hệ.', [], false);
at(-9); const reel = await art(p2, 'Reel ra mắt', 'video', { order: 2 }); await ver(p2, reel, 'lanon-reel-v1.mp4', 'Lá xoay quanh chai.'); await review(reel, 1, [cDao], { due: -2, msg: 'Nhờ chị duyệt để kịp lịch đăng.' });
for (const [t, w, f, du, e, st] of [['Vẽ chai và nhãn', nhien, -50, -44, 12, 'done'], ['Dàn nhãn sau theo quy định', nhien, -30, -24, 6, 'done'], ['Bài đăng tuần 1', nhien, -6, 2, 8, 'review'], ['Bài đăng tuần 2', nhien, 3, 8, 8, 'todo'], ['Reel: lồng nhạc', huy, -3, 1, 3, 'doing'], ['Chốt chữ trên bài', khoi, -2, 0, 1, 'todo']] as const) await task(p2, t, { who: w, from: f, due: du, est: e, status: st });
step('project 2');

// 3 · Phố Cà, finished
const p3 = await project({ name: 'Phố Cà: thực đơn mới', org: oP, start: -84, due: -40, summary: 'Thực đơn và teaser cho quán.', lead: khoi, staff: [nhien, huy], contacts: [[son, full, true]], milestones: [['Thực đơn', -60, true], ['Teaser', -45, true]], budget: 40 });
const cSon = p3.contacts[0].c;
at(-76); const menu = await art(p3, 'Thực đơn treo', 'image'); await ver(p3, menu, 'phoca-menu-v1.jpg', 'Nền giấy.'); at(-75); const f1 = await say(await C(son), menu, 1, pt(0.4, 0.12), 'Quán buổi tối tối lắm, nền sáng sẽ chói.'); const w1 = await review(menu, 1, [cSon]); at(-74); await decide(son, w1, 1, 'request_changes', 'Đổi nền tối, chữ vàng.'); await resolve([f1]); at(-70); await ver(p3, menu, 'phoca-menu-v2.jpg', 'Nền xanh đêm, chữ lớn hơn.', [f1]); const w2 = await review(menu, 2, [cSon]); at(-69, 20); await decide(son, w2, 2, 'approve', 'Chuẩn rồi.');
at(-58); const tz = await art(p3, 'Teaser hơi cà phê', 'video', { order: 1 }); await ver(p3, tz, 'phoca-teaser-v1.mp4', 'Hơi bốc, đèn phố.'); const w3 = await review(tz, 1, [cSon]); at(-56); await decide(son, w3, 1, 'approve', 'Duyệt, đăng tối nay.');
for (const [t, w] of [['Chụp món', chau], ['Dàn thực đơn', nhien], ['Dựng teaser', huy], ['Bàn giao tệp', khoi]] as const) await task(p3, t, { who: w, from: -80, due: -55, est: 5, status: 'done' });
// 4 · Trăng Rằm, finished
const p4 = await project({ name: 'Trăng Rằm: hộp bánh 2026', org: oT, start: -112, due: -78, summary: 'Poster và phim động cho mùa bánh.', lead: khoi, staff: [nhien, huy], contacts: [[son, full, true]], milestones: [['Poster', -95, true], ['Phim động', -84, true]] });
at(-106); const moon = await art(p4, 'Poster hộp bánh', 'image'); await ver(p4, moon, 'trangram-poster-v1.jpg', 'Trăng nhỏ, nhiều trời.'); const cSon4 = p4.contacts[0].c; const v1 = await review(moon, 1, [cSon4]); at(-103); const g1 = await say(await C(son), moon, 1, pt(0.5, 0.4), 'Trăng to lên, đèn lồng nổi hơn.'); await decide(son, v1, 1, 'request_changes', 'Trăng to hơn.'); await resolve([g1]); at(-99); await ver(p4, moon, 'trangram-poster-v2.jpg', 'Trăng lớn, đèn lớn.', [g1]); const v2 = await review(moon, 2, [cSon4]); at(-98, 18); await decide(son, v2, 2, 'approve', 'Chốt in.');
at(-90); const mot = await art(p4, 'Phim động 9 giây', 'video', { order: 1 }); await ver(p4, mot, 'trangram-motion-v1.mp4', 'Đèn lồng bay.'); const v3 = await review(mot, 1, [cSon4]); at(-86); await decide(son, v3, 1, 'approve', 'Duyệt.');
// 5 · Nhà Mộc
const p5 = await project({ name: 'Nhà Mộc: trang giới thiệu', org: oN, start: -24, due: 27, summary: 'Trang giới thiệu xưởng và bộ sưu tập mới.', lead: khoi, staff: [chau], contacts: [[dao, full, true], [chi, ['view', 'comment'], false]], milestones: [['Wireframe', -16, true], ['Giao diện', 10, true], ['Bàn giao', 27, false]], budget: 110, cap: 3 });
const cDao5 = p5.contacts[0].c;
at(-13); const web = await art(p5, 'Giao diện trang chủ', 'image'); await ver(p5, web, 'nhamoc-web-v1.jpg', 'Bố cục lần một.'); at(-12, 10); const h1 = await say(await C(dao), web, 1, pt(0.28, 0.16), 'Câu chính cần to hơn nữa.'), h2 = await say(await C(dao), web, 1, pt(0.2, 0.36), 'Thiếu nút đặt lịch xem xưởng.'); await say(await C(chi), web, 1, box(0.05, 0.5, 0.9, 0.25), 'Ba sản phẩm nhìn giống nhau quá.'); const k1 = await review(web, 1, [cDao5]); at(-10); await decide(dao, k1, 1, 'request_changes', 'Ba ý đã ghim.'); at(-2); await ver(p5, web, 'nhamoc-web-v2.jpg', 'Câu chính lớn, thêm nút đặt lịch.', [h1, h2], false);
for (const [t, w, f, du, e, st] of [['Wireframe ba trang', chau, -22, -16, 10, 'done'], ['Giao diện trang chủ', chau, -14, 4, 18, 'doing'], ['Trang sản phẩm', chau, 5, 14, 14, 'todo'], ['Chụp ảnh xưởng', nhien, 6, 12, 8, 'todo'], ['Nội dung tiếng Việt', khoi, 2, 10, 6, 'todo']] as const) await task(p5, t, { who: w, from: f, due: du, est: e, status: st });
// 6 · Gốm Thổ, finished
const p6 = await project({ name: 'Gốm Thổ: catalogue mùa khô', org: oG, start: -68, due: -30, summary: 'Bìa và bộ khung catalogue 24 món.', lead: vy, staff: [nhien], contacts: [[yen, full, true]], milestones: [['Bìa', -50, true], ['Ruột', -34, true]] });
at(-55); const cat = await art(p6, 'Bìa catalogue', 'image'); await ver(p6, cat, 'gomtho-catalog.jpg', 'Bốn dáng bình, nền đất.'); const u1 = await review(cat, 1, [p6.contacts[0].c]); at(-50, 8); await decide(yen, u1, 1, 'approve', 'Đúng chất đất, em duyệt.');
// 7 · Xe Đạp Xanh
const p7 = await project({ name: 'Xe Đạp Xanh: giao diện ứng dụng', org: oX, start: -18, due: 33, summary: 'Ba màn hình chính cho ứng dụng thuê xe.', lead: khoi, staff: [chau, nhien], contacts: [[son, full, true], [tam, full, false]], milestones: [['Luồng chính', -8, false], ['Ba màn hình', 6, true]], budget: 80 });
at(-5); const app = await art(p7, 'Ba màn hình chính', 'image'); await ver(p7, app, 'xedap-app.jpg', 'Chào, tìm xe, kết chuyến.'); at(-4, 21); await say(await C(tam), app, 1, pt(0.5, 0.3), 'Màn tìm xe nên có bản đồ.'); await review(app, 1, [p7.contacts[0].c, p7.contacts[1].c], { policy: 'all', due: 3 }); at(-3); const cyA = (await (await col('reviewCycles')).findOne({ workspaceId: ws._id, deliverableId: app, status: 'requested' }))!; await decide(tam, String(cyA._id), 1, 'approve', 'Ổn về hướng, chờ anh Sơn.');
for (const [t, w, f, du, e, st] of [['Sơ đồ luồng', chau, -17, -10, 6, 'done'], ['Bộ biểu tượng', nhien, -6, 4, 8, 'doing'], ['Trạng thái rỗng và lỗi', chau, 2, 12, 8, 'todo']] as const) await task(p7, t, { who: w, from: f, due: du, est: e, status: st });
// 8 · Sông Mây
const p8 = await project({ name: 'Sông Mây: bộ hình phim ngắn', org: oS, start: -31, due: 19, summary: 'Hình chính và trailer cho phim tài liệu.', lead: vy, staff: [huy, nhien], contacts: [[yen, full, true]], milestones: [['Hình chính', -15, true], ['Trailer', 7, true]], budget: 70 });
const cYen8 = p8.contacts[0].c;
at(-24); const keyv = await art(p8, 'Hình chính', 'image'); await ver(p8, keyv, 'songmay-key.jpg', 'Thuyền, nắng chiều.'); const n1 = await review(keyv, 1, [cYen8]); at(-22); await decide(yen, n1, 1, 'approve', 'Đẹp.');
at(-14); const tra = await art(p8, 'Trailer 9 giây', 'video', { order: 1 }); await ver(p8, tra, 'songmay-film-v1.mp4', 'Bản nháp.'); at(-13); const m1 = await say(await C(yen), tra, 1, tm(2.5), 'Buồm đổi màu cam cho hợp chủ đề.'), m2 = await say(await C(yen), tra, 1, span(6, 8.4), 'Ghi ngày chiếu thay cho “Sắp chiếu”.'); const n2 = await review(tra, 1, [cYen8]); at(-11, 14); await decide(yen, n2, 1, 'request_changes', 'Sửa màu buồm và dòng cuối.'); await resolve([m1, m2]); at(-4); await ver(p8, tra, 'songmay-film-v2.mp4', 'Buồm cam, ngày chiếu 15.02.', [m1, m2]); await review(tra, 2, [cYen8], { due: 1 });
for (const [t, w, f, du, e, st] of [['Chỉnh màu', huy, -10, -4, 6, 'done'], ['Phụ đề tiếng Anh', huy, 1, 8, 5, 'todo'], ['Poster rạp', nhien, 3, 15, 9, 'todo']] as const) await task(p8, t, { who: w, from: f, due: du, est: e, status: st });
// 9–11
const p9 = await project({ name: 'Tết Xanh: chiến dịch tặng mầm cây', org: oM, start: -7, due: 41, summary: 'Hình chính và bộ lì xì mầm cây.', lead: khoi, staff: [nhien], contacts: [[chi, full, false]], milestones: [['Ý tưởng', 5, true], ['Hình chính', 18, true]] });
at(-2, 10); const tet = await art(p9, 'Hình chính Tết', 'image'); await ver(p9, tet, 'tetxanh-key.jpg', 'Vòng lá, nắng vàng.'); at(-1, 16); await say(await C(chi), tet, 1, pt(0.5, 0.45), 'Thích vòng lá. Chữ có thể ấm hơn chút không?');
const p10 = await project({ name: 'Mầm Xanh: nhận diện trường', org: oM, start: -58, due: -12, summary: 'Nhận diện cho trường trong vườn.', lead: vy, staff: [nhien], contacts: [[dao, full, true]], milestones: [['Bảng nhận diện', -35, true], ['Sổ tay', -12, false]] });
at(-40); const brd = await art(p10, 'Bảng nhận diện', 'image'); await ver(p10, brd, 'mamxanh-board.jpg', 'Logo, màu, câu chữ.'); const q1 = await review(brd, 1, [p10.contacts[0].c]); at(-36); await decide(dao, q1, 1, 'approve', 'Bọn nhỏ rất thích.');
await project({ name: 'Bến Gió: biển hiệu và khăn', org: oB, start: -2, due: 55, summary: 'Biển hiệu, khăn và thẻ phòng.', lead: khoi, staff: [], milestones: [['Khảo sát', 8, false]], status: 'planned' });
for (const p of [p3, p4, p6, p10]) { at(p === p4 ? -77 : p === p3 ? -39 : p === p6 ? -29 : -11); await (await col('milestones')).updateMany({ projectId: p.id }, { $set: { status: 'done', completedAt: new Date() } }); await PJ.setProjectStatus(await M(moc), { id: String(p.id), status: 'completed' }); }
step('projects 3 to 11');

// ── Ratings and the public page ─────────────────────────────────────────────
for (const [u, p, score, comment, text] of [[son, p3, 5, 'Làm việc rất gọn.', 'Lần đầu tiên chúng tôi không phải dò lại tin nhắn để biết bản nào là bản cuối.'], [son, p4, 5, '', 'Góp ý đúng chỗ, sửa đúng chỗ, in đúng hẹn.'], [yen, p6, 4, 'Muốn có thêm bản in thử.', 'Studio hiểu chất liệu đất của chúng tôi.'], [dao, p10, 5, '', 'Từng lời duyệt đều có biên bản, nhà trường rất yên tâm.']] as const) { at(-9); await AD.submitSurvey((await C(u)) as any, { projectId: String(p.id), score, comment, testimonialConsent: true, testimonialText: text }); }
for (const [u, did] of [[son, menu], [son, tz], [son, moon], [son, mot], [yen, cat], [dao, brd], [dao, pack], [chi, gap], [yen, keyv]] as const) { at(-8); await SH.setShowcaseConsent(await C(u), { deliverableId: String(did), allow: true, showName: true }); }
at(-7); const ss = await (await col('surveys')).find({ workspaceId: ws._id }).toArray();
await SH.saveShowcase(await M(moc), { enabled: true, headline: 'Thương hiệu lớn lên như cây', about: 'Mộc Xanh là studio thiết kế, phim và giao diện. Chúng tôi làm chậm ở phần nghe, nhanh ở phần sửa, và không bao giờ để khách phải đoán bản nào là bản cuối.', services: ['Nhận diện thương hiệu', 'Bao bì', 'Phim ngắn', 'Trang giới thiệu', 'Bài mạng xã hội'], items: [menu, moon, pack, gap, keyv, brd, cat, tz, mot].map(String), testimonials: ss.map((s) => String(s._id)) });
at(-5, 20); for (const [n, e, co, b] of [['Anh Khôi Nguyên', 'khoinguyen@guest.example', 'Xưởng giấy Dó', 'Cần bộ nhận diện cho xưởng giấy thủ công, dự kiến ra mắt tháng ba.'], ['Chị Thảo', 'thao@guest.example', 'Tiệm hoa Cỏ', 'Muốn làm bao bì và bài đăng mùa Tết.']] as const) await CL.saveLead(O, { id: null, name: n, company: co, email: e, phone: '', stage: 'new', source: 'Trang giới thiệu', nextAction: 'Gọi lại', nextAt: iso(1), brief: b, consent: true } as any);
for (const [n, co, st, na, nd] of [['Anh Vinh', 'Trà Đá Vỉa Hè', 'qualified', 'Gửi báo giá', 2], ['Chị Ngân', 'Yoga Tre', 'proposal', 'Chờ phản hồi đề xuất', 4], ['Anh Bách', 'Nông trại Ba Vì', 'won', '', 0], ['Chị Hiền', 'Sách Cũ', 'lost', '', 0], ['Anh Lực', 'Homestay Suối', 'qualified', 'Hẹn khảo sát', 6]] as const) await CL.saveLead(O, { id: null, name: n, company: co, email: '', phone: '', stage: st, source: 'Giới thiệu', nextAction: na, nextAt: nd ? iso(nd) : null, brief: 'Đang tìm studio thiết kế.', consent: true } as any).catch((e) => console.log('lead', n, e.code ?? e.message));
step('ratings, showcase, leads');

// ── Requests ────────────────────────────────────────────────────────────────
const req = async (u: typeof moc, o: Id, title: string, goal: string, day: number) => { at(day, 11); const x = await C(u), id = await RQ.saveDraft(x, { id: null, opKey: op(), orgId: String(o), serviceId: null, title, answers: { goal, audience: 'Khách hiện có', size: 'Theo tư vấn của studio' }, attachments: [] }); await RQ.submitRequest(x, { id }); return id; };
const r1 = await req(chi, oR, 'Thẻ phòng và bảng chỉ dẫn', 'Khách tìm được lối trong rừng.', -21), r2 = await req(dao, oL, 'Hộp quà Tết', 'Bộ ba trong một hộp.', -6), r3 = await req(son, oP, 'Tem dán ly mang đi', 'Ly có tên quán.', -4); await req(chi, oR, 'Bộ ảnh đăng tuần khai trương', 'Đếm ngược tới 20.01.', -1); await req(yen, oS, 'Khung hình mạng xã hội cho phim', 'Đăng mỗi ngày một khung.', -1); const r6 = await req(son, oX, 'Áo đồng phục đội xe', 'Nhận ra nhân viên từ xa.', -15);
at(-20); const tr = async (id: string, to: any, reason = '', override = false) => RQ.transition(await M(moc), { id, to, reason, override }); await tr(r1, 'accepted', 'Đủ thông tin', true); await tr(r1, 'in_progress').catch(() => {}); at(-5); await tr(r2, 'needs_info', 'Cho studio xin kích thước hộp và số lượng.'); at(-3); await tr(r3, 'accepted', 'Đủ thông tin', true); at(-14); await tr(r6, 'rejected', 'Ngoài nhóm dịch vụ hiện tại, studio gợi ý xưởng may quen.');
for (const id of [r1, r3]) await RQ.assignRequest(await M(moc), { id, assigneeId: String(nhien._id), dueAt: iso(9), priority: 'high' } as any);

// ── Quotes, change requests, money ──────────────────────────────────────────
const line = (description: string, unit: string) => ({ description, qty: '1', unit });
const quote = async (day: number, o: Id, title: string, lines: ReturnType<typeof line>[], x: object = {}) => { at(day); const id = await QT.saveQuote(await M(moc), { id: null, orgId: String(o), title, scope: 'Theo phạm vi đã trao đổi.', timeline: '4 tuần', terms: 'Gồm số vòng sửa ghi trong báo giá. Phát sinh báo riêng.', revisionCap: 2, validUntil: iso(14), schedule: [{ label: 'Đặt cọc', percent: '40', dueDays: 3 }, { label: 'Khi duyệt', percent: '60', dueDays: 14 }], lines, discountType: 'none', discountValue: '', taxPercent: '8', currency: 'VND', ...x } as any); return id; };
const send = async (id: string) => QT.sendQuote(await M(moc), { id }), ans = async (u: typeof moc, id: string, ok: boolean, note: string) => QT.decideQuote(await C(u), { id, accept: ok, confirm: true, note, opKey: op() });
const qa = await quote(-37, oR, 'Gói mùa khai trương', [line('Poster khai trương', '12.000.000'), line('Tờ gấp ba', '9.000.000'), line('Phim giới thiệu', '24.000.000')]); await send(qa); at(-36); await ans(chi, qa, true, 'Đồng ý triển khai.');
const qb = await quote(-50, oL, 'Bao bì và ra mắt', [line('Bao bì bộ ba', '26.000.000'), line('Bộ bài đăng', '9.600.000')]); await send(qb); at(-49); await ans(dao, qb, true, 'Duyệt.');
const qc = await quote(-4, oS, 'Poster rạp và phụ đề', [line('Poster rạp', '11.000.000'), line('Phụ đề tiếng Anh', '3.500.000')], { discountType: 'percent', discountValue: '5' }); await send(qc);
const qd = await quote(-29, oX, 'Đồng phục đội xe', [line('Thiết kế áo', '6.000.000')]); await send(qd); at(-27); await ans(son, qd, false, 'Để quý sau.').catch((e) => console.log('quote reject', e.code ?? e.message));
await quote(-1, oB, 'Biển hiệu và khăn', [line('Biển hiệu', '8.500.000'), line('Khăn và thẻ phòng', '5.200.000')]);
step('requests, quotes');
const pr = (desc: string, n: number, tax = 800) => price({ lines: [{ description: desc, qtyMilli: 1000, unitMinor: n }], discount: { type: 'none', value: 0 }, taxBp: tax, currency: 'VND' });
const invoice = async (day: number, o: Id, p: Proj | null, title: string, n: number, due: number, issue = true) => { at(day); const x = await M(moc), id = await IV.saveInvoice(x, { id: null, orgId: String(o), projectId: p ? String(p.id) : null, title, dueAt: iso(due), notes: '' } as any, pr(title, n)); if (issue) await IV.issueInvoice(x, { id }); return id; };
let bank = 1000; const pay = async (day: number, inv: string, amount?: number) => { at(day, 15); const v = (await (await col('studioInvoices')).findOne({ _id: oid(inv) }))!; await IV.confirmPayment(await M(cuc), { paymentId: null, invoiceId: inv, amount: String(amount ?? v.totals.totalMinor), receivedAt: iso(day), bankRef: 'MX' + ++bank, reason: '', method: 'bank_transfer', opKey: op() } as any); };
const i1 = await invoice(-104, oT, p4, 'Trăng Rằm · đặt cọc', 10_000_000, -100); await pay(-101, i1); const i2 = await invoice(-80, oT, p4, 'Trăng Rằm · quyết toán', 15_000_000, -66); await pay(-70, i2);
const i3 = await invoice(-80, oP, p3, 'Phố Cà · đặt cọc', 7_000_000, -76); await pay(-77, i3); const i4 = await invoice(-42, oP, p3, 'Phố Cà · quyết toán', 10_500_000, -28); await pay(-30, i4);
const i5 = await invoice(-64, oG, p6, 'Gốm Thổ · trọn gói', 18_000_000, -40); await pay(-45, i5, 10_000_000); await pay(-25, i5, 9_440_000);
const i6 = await invoice(-48, oL, p2, 'Lá Non · đợt 1', 14_240_000, -44); await pay(-43, i6); await invoice(-12, oL, p2, 'Lá Non · đợt 2', 21_360_000, -3);
const i8 = await invoice(-35, oR, p1, 'Rừng Mây · đặt cọc', 18_000_000, -31); await pay(-32, i8); const i9 = await invoice(-6, oR, p1, 'Rừng Mây · đợt 2', 27_000_000, 8); at(-1, 10); await IV.submitPayment(await C(chi), { invoiceId: i9, amount: '15000000', note: 'Đã chuyển sáng nay, phần còn lại tuần sau.', evidenceAssetId: null, opKey: op() } as any);
const i10 = await invoice(-55, oM, p10, 'Mầm Xanh · nhận diện', 28_000_000, -20); await pay(-22, i10); const i11 = await invoice(-20, oS, p8, 'Sông Mây · đặt cọc', 12_000_000, -10); await pay(-9, i11, 6_000_000); await invoice(-15, oN, p5, 'Nhà Mộc · đặt cọc', 13_200_000, 5); await invoice(-1, oX, p7, 'Xe Đạp Xanh · đợt 1', 16_000_000, 12, false);
for (const [p, t, desc, amt, days, rounds, ok, u] of [[p1, 'Thêm bản poster ngang cho sảnh', 'Dàn lại bố cục 1920×1080.', '3.500.000', 3, 1, null, chi], [p2, 'Thêm nhãn phụ tiếng Anh', 'Nhãn phụ cho ba sản phẩm.', '2.400.000', 2, 1, true, dao], [p5, 'Thêm trang tuyển dụng', 'Một trang ngoài phạm vi.', '4.800.000', 5, 1, false, dao]] as const) { at(-11); const id = await QT.saveChangeRequest(await M(moc), { id: null, projectId: String(p.id), deliverableId: null, title: t, description: desc, amount: amt, deadlineDays: days, extraRevisions: rounds, startPolicy: 'on_accept' } as any); await QT.sendCr(await M(moc), { id }); if (ok != null) { at(-9, 10); await QT.decideCr(await C(u), { id, accept: ok, confirm: true, note: ok ? 'Đồng ý.' : 'Chưa cần lúc này.', opKey: op() }).catch((e) => console.log('cr', t, e.code ?? e.message)); } }
step('invoices, payments, changes');

// ── Time: twelve weeks, plausible days, earlier weeks approved ──────────────
at(-100); await (await col('rateCards')).updateMany({ workspaceId: ws._id }, { $set: { from: new Date() } });
now0();
const R = await (await col('rateCards')).find({ workspaceId: ws._id }).toArray(), rate = (u: typeof moc) => R.find((r) => String(r.userId) === String(u._id)) as any;
const plan: [typeof moc, Proj[], string[]][] = [[nhien, [p1, p2, p6, p10, p9], ['Vẽ', 'Dàn trang', 'Chỉnh màu', 'Xuất tệp']], [huy, [p1, p2, p8], ['Dựng phim', 'Chỉnh màu', 'Âm thanh']], [chau, [p5, p7], ['Giao diện', 'Nguyên mẫu', 'Trạng thái màn hình']], [khoi, [p1, p2, p5, p8, p9], ['Họp khách', 'Viết brief', 'Kiểm tra']], [moc, [p1, p4, p3, p5], ['Định hướng', 'Duyệt nội bộ']]];
const rows: any[] = []; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
for (let day = -84; day <= -1; day++) { const wd = new RealDate(RealDate.now() + day * DAY).getUTCDay(); if (wd === 0 || wd === 6) continue; for (const [u, ps, notes] of plan) { if (rnd() < 0.22) continue; const n = rnd() < 0.45 ? 2 : 1; let h = 2 + Math.floor(rnd() * 2); for (let k = 0; k < n; k++) { const m = 60 + Math.floor(rnd() * 8) * 20, p = ps[Math.floor(rnd() * ps.length)], s = new RealDate(RealDate.now() + day * DAY); s.setUTCHours(h, 0, 0, 0); const wk = weekOf(s, 'Asia/Ho_Chi_Minh'), r = rate(u); rows.push({ _id: new ObjectId(), workspaceId: ws._id, userId: u._id, projectId: p.id, taskId: null, startedAt: s, endedAt: new RealDate(+s + m * 60_000), minutes: m, note: notes[Math.floor(rnd() * notes.length)], billable: rnd() > 0.15, billRateMinor: r?.billRateMinor ?? r?.bill ?? null, costRateMinor: r?.costRateMinor ?? r?.cost ?? null, currency: 'VND', status: day < -14 ? 'approved' : day < -7 ? 'submitted' : 'open', week: wk, history: [], createdAt: s, updatedAt: s }); h += Math.ceil(m / 60) + 1; } } }
await (await col('timeEntries')).insertMany(rows);
const weeks = new Map<string, any>(); for (const r of rows) { const k = r.userId + r.week, w = weeks.get(k) ?? { userId: r.userId, week: r.week, minutes: 0, st: new Set<string>() }; w.minutes += r.minutes; w.st.add(r.status); weeks.set(k, w); }
for (const w of weeks.values()) { const st = w.st.has('open') ? null : w.st.has('submitted') ? 'submitted' : 'approved'; if (!st) { await (await col('timeEntries')).updateMany({ workspaceId: ws._id, userId: w.userId, week: w.week }, { $set: { status: 'open' } }); continue; } await (await col('timeEntries')).updateMany({ workspaceId: ws._id, userId: w.userId, week: w.week }, { $set: { status: st } }); await (await col('timesheets')).insertOne({ _id: new ObjectId(), workspaceId: ws._id, userId: w.userId, week: w.week, status: st, minutes: w.minutes, ...(st === 'approved' ? { decidedBy: moc._id } : {}), ...stamp() } as any); }
at(-20); const x0 = await M(moc);
await TM.createRetainer(x0, { orgId: String(oL), projectId: null, name: 'Chăm kênh hằng tháng', unit: 'minute', quota: '24', rolloverCap: '6', allowNegative: false, start: iso(-20), opKey: op() } as any); const ret = (await (await col('retainers')).findOne({ workspaceId: ws._id }))!; at(-12); await TM.spendRetainer(await M(moc), { retainerId: String(ret._id), amount: 390, note: 'Bài đăng hai tuần', opKey: op() } as any);
await TM.addCredits(await M(moc), { orgId: String(oP), type: 'purchase', amount: 12, note: 'Gói 12 credit', expiresAt: null, opKey: op() } as any);
step(rows.length + ' time entries, retainers, credits');

// ── The second studio: same platform, separate tenant, one shared person ────
at(-60);
const wsB = await WS.createWorkspace(truc, { name: 'Khung Trúc Film', slug: 'khung-truc', industry: 'video', timezone: 'Asia/Ho_Chi_Minh', currency: 'VND' }); await D.givePlan(wsB._id, 'studio', 200);
await (await col('memberships')).insertOne({ _id: new ObjectId(), workspaceId: wsB._id, userId: vy._id, role: 'manager', status: 'active', grants: [], permVersion: 1, ...stamp() } as any);
const BC = await M(truc, wsB), oV = await CL.createOrg(BC, D.orgDoc('Vườn Ươm Nhỏ')), pB = await PJ.createProject(BC, { name: 'Phim vườn ươm', orgId: String(oV), dueAt: iso(20) } as any); await PJ.setProjectStatus(await M(truc, wsB), { id: String(pB._id), status: 'active' });
const conB = await D.join(await M(truc, wsB), oV, dao, [pB._id], full, { billing: true }); const dB = await D.seedDeliverable(await M(truc, wsB), pB._id, 'Đoạn mở đầu', 'video'); at(-6); await D.seedVersion(await M(truc, wsB), pB._id, dB, 'songmay-film-v1.mp4', 'Bản nháp.'); await RV.requestReview(await M(truc, wsB), { deliverableId: String(dB), versionNumber: 1, reviewers: [String(conB._id)], policy: 'any', namedId: null, dueAt: iso(4), message: '' } as any);

// ── Platform side ───────────────────────────────────────────────────────────
at(-3); await AD.openTicket(moc, { subject: 'Xin hướng dẫn gắn tên miền riêng', body: 'Studio muốn cổng khách chạy trên tên miền của mình, có được không ạ?' } as any).catch((e) => console.log('ticket', e.code ?? e.message));
now0();
// Queued work from a shifted clock must not fire reminders at anyone; due reviews are simply overdue on screen.
await (await col('jobs')).deleteMany({ workspaceId: { $in: [ws._id, wsB._id] } });
await (await col('workspaces')).updateMany({ _id: { $in: [ws._id, wsB._id] } }, { $set: { 'onboarding.dismissed': true } });
for (const w of [ws, wsB]) await recount(w._id);
// Older notices are read, recent ones wait in the bell.
await (await col('notifications')).updateMany({ workspaceId: ws._id, createdAt: { $lt: addDays(new Date(), -4) } }, { $set: { readAt: new Date() } });
step('done');

const list: [string, string, string][] = [
  [moc.email, 'Chủ sở hữu studio', '/w/moc-xanh'], [vy.email, 'Quản trị (và quản lý ở Khung Trúc)', '/w/moc-xanh'], [khoi.email, 'Quản lý dự án', '/w/moc-xanh'], [nhien.email, 'Thành viên: thiết kế', '/w/moc-xanh'], [huy.email, 'Thành viên: dựng phim', '/w/moc-xanh'], [chau.email, 'Thành viên: giao diện', '/w/moc-xanh'], [cuc.email, 'Vai trò tuỳ chỉnh: kế toán', '/w/moc-xanh'],
  [chi.email, 'Khách: xem, góp ý, duyệt, thanh toán', '/p/moc-xanh'], [tam.email, 'Khách: góp ý (duyệt ở Xe Đạp Xanh)', '/p/moc-xanh'], [yen.email, 'Khách: chỉ xem ở Rừng Mây, duyệt ở Gốm Thổ và Sông Mây', '/p/moc-xanh'], [son.email, 'Khách của Phố Cà, Trăng Rằm, Xe Đạp Xanh', '/p/moc-xanh'], [dao.email, 'Khách của Lá Non, Nhà Mộc, Mầm Xanh; và của Khung Trúc', '/p/moc-xanh'],
  [truc.email, 'Chủ studio thứ hai', '/w/khung-truc'], [root.email, 'Quản trị nền tảng', '/admin'], [fin.email, 'Tài chính nền tảng', '/admin'], [sup.email, 'Hỗ trợ nền tảng', '/admin'],
];
console.table(list.map(([email, role, at]) => ({ email, role, at })));
console.log('Password for every account: ' + password + '\nPublic page: /s/moc-xanh');
writeFileSync('.accounts.local.md', '# Tài khoản mẫu (không commit, đổi trước khi deploy)\n\nMật khẩu chung: `' + password + '`\n\n| Email | Vai trò | Vào |\n|---|---|---|\n' + list.map((r) => '| ' + r.join(' | ') + ' |').join('\n') + '\n\nTrang công khai: /s/moc-xanh\n');
await closeDb();

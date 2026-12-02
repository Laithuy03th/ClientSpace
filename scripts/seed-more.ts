/**
 * Fills the screens db:rich leaves empty, the way a studio would after a few months of use: templates, a request form,
 * custom fields, saved filters, a monthly invoice, scheduled reports, deciders per topic, brand standards with their
 * sources, change evidence on the latest versions, a campaign matrix, a cost scenario, a guest link, pending invites,
 * and on the platform side a coupon, contact-form leads and a marketing note.
 * Additive, refuses production, runs once (marker in systemState). Everything goes through the domain services.
 * Synthetic people and money only; every address is a reserved test domain and is on the suppression list.
 *   npm run db:more            → moc-xanh (made by db:rich, then db:v2)
 */
import { closeDb, col, db, oid, type ObjectId } from '../src/lib/db';
import { env } from '../src/lib/env';
import { migrate } from '../src/lib/migrations';
import { buildClientCtx, buildMemberCtx } from '../src/lib/context';
import { parse } from '../src/lib/validate';
import { ymd } from '../src/lib/time';
import { price } from '../src/lib/money';

(env() as { EMAIL_PROVIDER: string }).EMAIL_PROVIDER = 'none';
if (env().APP_ENV === 'production') { console.error('Refused: APP_ENV=production.'); process.exit(1); }
await migrate(await db(), { log: () => {} });
const PJ = await import('../src/modules/projects/service');
const QT = await import('../src/modules/quotes/service');
const RQ = await import('../src/modules/requests/service');
const IV = await import('../src/modules/invoices/service');
const RP = await import('../src/modules/reporting/service');
const AU = await import('../src/modules/decisions/authority');
const RU = await import('../src/modules/decisions/rules');
const EV = await import('../src/modules/decisions/evidence');
const CA = await import('../src/modules/decisions/campaign');
const SC = await import('../src/modules/decisions/scenario');
const GL = await import('../src/modules/proofing/guests');
const WS = await import('../src/modules/workspaces/service');
const CL = await import('../src/modules/clients/service');
const BI = await import('../src/modules/billing/service');
const AD = await import('../src/modules/admin/service');

const MARK = 'seed_more_v1';
const S = await col('systemState');
if (await S.findOne({ _id: MARK } as any)) { console.log('Already there: ' + MARK + '. Nothing changed.'); await closeDb(); process.exit(0); }
const ws = await (await col('workspaces')).findOne({ slug: 'moc-xanh' });
if (!ws) { console.error('Run npm run db:rich (and db:v2) first.'); await closeDb(); process.exit(1); }
const W = ws._id;
const fresh = { _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() } as any;
const user = async (local: string) => (await (await col('users')).findOne({ email: local + '@mocxanh.test' })) ?? (console.error('missing user ' + local), process.exit(1));
const wsNow = async () => (await (await col('workspaces')).findOne({ _id: W }))!;
const M = async (local = 'chu') => (await buildMemberCtx(await user(local), await wsNow(), fresh))!;
const C = async (local: string) => (await buildClientCtx(await user(local), await wsNow(), fresh))!;
const iso = (n: number) => ymd(new Date(Date.now() + n * 86_400_000), 'Asia/Ho_Chi_Minh');
const project = async (name: string) => (await (await col('projects')).findOne({ workspaceId: W, name })) ?? (console.error('missing project ' + name), process.exit(1));
const org = async (name: string) => (await (await col('clientOrgs')).findOne({ workspaceId: W, name }))!;
const deliverable = async (p: { _id: ObjectId }, title: string) => (await (await col('deliverables')).findOne({ workspaceId: W, projectId: p._id, title, deletedAt: null }))!;
const contact = async (orgId: ObjectId, local: string) => { const u = await user(local); return (await (await col('clientContacts')).findOne({ workspaceId: W, orgId, userId: u._id }))!; };
const firstThread = async (d: { _id: ObjectId }, n: number, starts: string) => { const ts = await (await col('threads')).find({ workspaceId: W, deliverableId: d._id, versionNumber: n, visibility: 'client' }).toArray(); for (const t of ts) { const c = await (await col('comments')).findOne({ threadId: t._id }, { sort: { createdAt: 1 } }); if (c?.body.startsWith(starts)) return t; } return null; };
const step = async (label: string, f: () => Promise<unknown>) => { try { await f(); console.log('ok    ' + label); } catch (e: any) { console.log('skip  ' + label + ': ' + (e?.code ?? '') + ' ' + (e?.message ?? e)); } };

const pRM = await project('Rừng Mây: mùa khai trương'), pLN = await project('Lá Non: bao bì và ra mắt'), pPC = await project('Phố Cà: thực đơn mới'), pGT = await project('Gốm Thổ: catalogue mùa khô'), pNM = await project('Nhà Mộc: trang giới thiệu'), pTX = await project('Tết Xanh: chiến dịch tặng mầm cây'), pSM = await project('Sông Mây: bộ hình phim ngắn');
const oR = await org('Rừng Mây Resort'), oL = await org('Lá Non Skincare');
const cChi = await contact(oR._id, 'khach'), cTam = await contact(oR._id, 'gopy');

// Nothing is ever mailed to these synthetic addresses.
await (await col('emailSuppressions')).bulkWrite(['thuctap@mocxanh.test', 'my.luong@rungmay.example', 'lienhe1@guest.example', 'lienhe2@guest.example', 'lienhe3@guest.example'].map((e) => ({ updateOne: { filter: { _id: e }, update: { $setOnInsert: { reason: 'synthetic seed account', createdAt: new Date() } }, upsert: true } })) as any);

// ── Templates the studio reuses ─────────────────────────────────────────────
await step('project templates', async () => {
  await PJ.saveAsTemplate(await M(), parse(PJ.saveTemplateInput, { projectId: String(pPC._id), name: 'Quán F&B: thực đơn và teaser', description: 'Thực đơn treo, teaser 9 giây, hai vòng sửa. Lấy từ dự án Phố Cà.' }));
  await PJ.saveAsTemplate(await M(), parse(PJ.saveTemplateInput, { projectId: String(pGT._id), name: 'Catalogue sản phẩm', description: 'Bìa và khung ruột cho catalogue khoảng 24 món.' }));
});
await step('quote template', async () => {
  const q = (await (await col('quotes')).findOne({ workspaceId: W, title: 'Gói mùa khai trương' }))!;
  await QT.saveQuoteTemplate(await M(), parse(QT.quoteTplInput, { quoteId: String(q._id), name: 'Gói khai trương: poster, tờ gấp, phim' }));
});
await step('request form for brand identity', async () => {
  await RQ.saveForm(await M(), parse(RQ.formInput, { name: 'Brief nhận diện thương hiệu', fields: [
    { key: 'brand', label: 'Tên thương hiệu', type: 'text', required: true },
    { key: 'what', label: 'Bạn bán gì, cho ai?', type: 'textarea', required: true, help: 'Hai ba câu là đủ.' },
    { key: 'stage', label: 'Thương hiệu đang ở giai đoạn nào?', type: 'select', required: true, options: ['Mới ra mắt', 'Làm mới', 'Mở rộng sản phẩm'] },
    { key: 'old_logo', label: 'Có muốn giữ gì từ logo cũ?', type: 'textarea', required: false, showIf: { key: 'stage', equals: 'Làm mới' } },
    { key: 'like', label: 'Ba thương hiệu bạn thích và vì sao', type: 'textarea', required: false },
    { key: 'launch', label: 'Ngày cần dùng', type: 'date', required: false },
    { key: 'budget', label: 'Ngân sách dự kiến (đồng)', type: 'number', required: false },
  ] }));
  const f = (await (await col('formTemplates')).findOne({ workspaceId: W, name: 'Brief nhận diện thương hiệu' }))!;
  const sv = (await (await col('services')).findOne({ workspaceId: W, name: 'Nhận diện thương hiệu' }))!;
  await RQ.saveService(await M(), { id: String(sv._id), name: sv.name, description: sv.description, outputs: sv.outputs, slaDays: sv.slaDays, price: '28.000.000', showPrice: sv.showPrice, conditions: sv.conditions, formTemplateId: String(f._id), active: true, creditCost: sv.creditCost ?? 0 } as any);
});
await step('custom fields', async () => {
  const x = await M();
  await PJ.addCustomField(x, parse(PJ.customFieldInput, { entity: 'project', label: 'Kênh phát hành', type: 'select', options: 'In ấn\nMạng xã hội\nWeb\nPhòng chiếu' }));
  await PJ.addCustomField(x, parse(PJ.customFieldInput, { entity: 'project', label: 'Mã hợp đồng', type: 'text', options: '' }));
  await PJ.addCustomField(x, parse(PJ.customFieldInput, { entity: 'task', label: 'Khổ in', type: 'text', options: '' }));
  const F = await (await col('customFields')).find({ workspaceId: W, entity: 'project' }).toArray(), k = (l: string) => F.find((f) => f.label === l)!.key;
  for (const [p, ch, hd] of [[pRM, 'In ấn', 'HĐ-2025-031'], [pLN, 'Mạng xã hội', 'HĐ-2025-027'], [pNM, 'Web', 'HĐ-2025-034'], [pSM, 'Phòng chiếu', 'HĐ-2025-033']] as const) await PJ.setProjectCustom(await M(), { id: String(p._id), custom: { [k('Kênh phát hành')]: ch, [k('Mã hợp đồng')]: hd } });
});
await step('saved filters', async () => {
  await PJ.saveView(await M('quanly'), parse(PJ.viewInput, { scope: 'projects', name: 'Dự án tôi phụ trách', query: 'mine=1&status=active' }));
  await PJ.saveView(await M('quanly'), parse(PJ.viewInput, { scope: 'tasks:' + String(pRM._id), name: 'Việc của Nhiên', query: 'assignee=' + String((await user('thietke'))._id) }));
});

// ── Money and reports on a rhythm ───────────────────────────────────────────
await step('monthly invoice (draft, repeats each month)', async () => {
  const x = await M(), id = await IV.saveInvoice(x, parse(IV.invoiceMeta, { orgId: String(oL._id), projectId: '', title: 'Lá Non · chăm kênh hằng tháng', dueAt: iso(12), notes: 'Gói 24 giờ mỗi tháng, giờ dư chuyển sang tháng sau tối đa 6 giờ.' }), price({ lines: [{ description: 'Chăm kênh hằng tháng (24 giờ)', qtyMilli: 1000, unitMinor: 7_200_000 }], discount: { type: 'none', value: 0 }, taxBp: 800, currency: 'VND' }));
  await IV.makeRecurring(x, parse(IV.recurringInput, { invoiceId: id, everyMonths: 1, firstAt: iso(29), dueDays: 10 }));
});
await step('scheduled reports', async () => {
  await RP.scheduleReport(await M(), parse(RP.scheduleInput, { report: 'approvals', every: 'week' }));
  await RP.scheduleReport(await M('quantri'), parse(RP.scheduleInput, { report: 'workweek', every: 'month' }));
});

// ── Who decides what, and the standards the brand has agreed to ─────────────
await step('deciders per topic (Rừng Mây)', async () => {
  for (const topic of ['thanh toán', 'chữ', 'hình ảnh']) await AU.setOwner(await M('quanly'), parse(AU.grantInput, { projectId: String(pRM._id), topic, contactId: String(cChi._id) }));
  await AU.delegate(await C('khach'), parse(AU.delegateInput, { projectId: String(pRM._id), topic: 'hình ảnh', contactId: String(cTam._id), days: 10 }));
});
await step('brand standards (Rừng Mây, Lá Non)', async () => {
  const poster = await deliverable(pRM, 'Poster khai trương'), t1 = await firstThread(poster, 1, 'Tên khu nghỉ'), t3 = await firstThread(poster, 2, 'Dòng “đi bằng chân trần”');
  const base = { rootId: '', projectId: '', contactId: '', decisionId: '', effectiveAt: '', expiresAt: '', exceptionOf: '', reason: '' };
  const a = await RU.proposeRule(await M('quanly'), parse(RU.ruleInput, { ...base, orgId: String(oR._id), scope: 'brand', text: 'Tên “Rừng Mây” phải đọc được từ 5 mét: chữ tên cao ít nhất 1/12 chiều cao khổ.', check: 'Đo chiều cao chữ tên trên bản in thử.', topic: 'chữ', threadId: t1 ? String(t1._id) : '' }));
  await RU.decideRule(await C('khach'), parse(RU.confirmRuleInput, { id: a, text: '', decision: 'confirm', reason: 'Đúng như đã góp ý ở poster v1.' }));
  await RU.proposeRule(await M('quanly'), parse(RU.ruleInput, { ...base, orgId: String(oR._id), scope: 'brand', text: 'Chữ không đè lên mặt trời hoặc mặt trăng.', check: 'Xem vùng quanh hình tròn sáng nhất.', topic: 'chữ', threadId: t3 ? String(t3._id) : '' }));
  const b = await RU.proposeRule(await M('quanly'), parse(RU.ruleInput, { ...base, orgId: String(oL._id), scope: 'brand', text: 'Chai xanh đậm, nắp vàng nhạt, lá rõ; không dùng nền trắng toàn phần.', check: 'So với bao bì bộ ba v2 đã duyệt.', topic: 'màu', reason: 'Chốt ở bao bì bộ ba v2.' }));
  await RU.decideRule(await C('khach3'), parse(RU.confirmRuleInput, { id: b, text: '', decision: 'confirm', reason: '' }));
});

// ── What was changed, item by item, on the latest versions ──────────────────
async function evidence(p: { _id: ObjectId }, title: string, member: string, client: string | null, passes: number) {
  const d = await deliverable(p, title), n = d.publishedVersionNumber; if (!n || n < 2) throw new Error('needs a second version');
  const m = await EV.matrix(await M(member), String(d._id), n);
  let k = 0;
  for (const r of m.rows) {
    const it = (await (await col('evidenceItems')).findOne({ _id: r._id }))!;
    await EV.claim(await M(member), parse(EV.claimInput, { id: String(it._id), rev: it.rev, claim: k === m.rows.length - 1 && m.rows.length > 2 ? 'alternative' : 'done', note: k === m.rows.length - 1 && m.rows.length > 2 ? 'Giữ bố cục, đổi cách: dời khối chữ xuống thay vì thu nhỏ hình.' : 'Đã sửa đúng vùng đã ghim.', regions: [], keepOut: [] }));
    if (client && k < passes) { const again = (await (await col('evidenceItems')).findOne({ _id: r._id }))!; await EV.confirm(await C(client), parse(EV.confirmInput, { id: String(again._id), rev: again.rev, result: 'pass', method: 'side_by_side', coverage: 'Cả khổ', note: '' })); }
    k++;
  }
  return m.rows.length;
}
await step('change evidence: Rừng Mây poster', () => evidence(pRM, 'Poster khai trương', 'thietke', 'khach', 2));
await step('change evidence: Sông Mây trailer', () => evidence(pSM, 'Trailer 9 giây', 'dungphim', 'xem', 1));

// ── A campaign matrix for Tết ───────────────────────────────────────────────
await step('campaign: Tết Xanh', async () => {
  const id = await CA.saveCampaign(await M('quanly'), parse(CA.campaignInput, { projectId: String(pTX._id), name: 'Tết Xanh 2027: lì xì mầm cây', goal: 'Phụ huynh đăng ký nhận lì xì mầm cây cho con trước 25 tháng Chạp.', channels: 'Facebook, Instagram, Zalo', formats: '1:1, 9:16', locales: 'vi', freezeReleased: true, branches: 'Ấm áp: lì xì mầm cây gửi ông bà\nVui nhộn: các bạn nhỏ thi trồng cây' }));
  const key = await deliverable(pTX, 'Hình chính Tết'), cells = await (await col('campaignCells')).find({ campaignId: oid(id) }).sort({ channel: 1, format: 1, branch: 1 }).toArray();
  const nhien = await user('thietke'), huy = await user('dungphim');
  for (const [n, c] of cells.entries()) await CA.saveCell(await M('quanly'), parse(CA.cellInput, { id: String(c._id), deliverableId: n === 0 ? String(key._id) : '', ownerId: String((c.format === '9:16' ? huy : nhien)._id), required: 'logo, câu chính, hạn đăng ký', provided: n === 0 ? 'logo, câu chính' : '', note: c.format === '9:16' ? 'Chừa 250 px trên và dưới cho giao diện ứng dụng.' : '', rendition: '' }));
  await CA.saveComponent(await M('quanly'), parse(CA.componentInput, { campaignId: id, name: 'Logo Mầm Xanh', kind: 'logo', value: 'Bản ngang, nền sáng, tối thiểu 120 px.', usedBy: [], reason: '' }));
  await CA.saveComponent(await M('quanly'), parse(CA.componentInput, { campaignId: id, name: 'Câu chính', kind: 'copy', value: 'Tết này, lì xì một mầm xanh.', usedBy: [], reason: '' }));
});

// ── A cost and date scenario before answering a change ──────────────────────
await step('scenario: Nhà Mộc recruitment page', async () => {
  const chau = String((await user('laptrinh'))._id), khoi = String((await user('quanly'))._id);
  await SC.run(await M(), parse(SC.scenarioInput, { projectId: String(pNM._id), offerId: '', title: 'Trang tuyển dụng: làm ngay hay gộp vào bàn giao', start: iso(1), cases: [
    { name: 'Làm ngay', fee: '4.800.000', currency: 'VND', external: '', work: [{ label: 'Thiết kế trang', userId: chau, low: '10', high: '16' }, { label: 'Viết nội dung', userId: khoi, low: '3', high: '5' }] },
    { name: 'Gộp vào bàn giao', fee: '4.200.000', currency: 'VND', external: '', work: [{ label: 'Thiết kế trang theo khung sẵn', userId: chau, low: '6', high: '9', afterPrev: true }, { label: 'Viết nội dung', userId: khoi, low: '3', high: '5' }] },
  ] }));
});

// ── People outside the studio ───────────────────────────────────────────────
await step('guest link for the print shop', async () => {
  await GL.createGuestLink(await M('quanly'), parse(GL.guestLinkInput, { deliverableId: String((await deliverable(pRM, 'Tờ gấp ba'))._id), label: 'Nhà in Đông Á (xem, góp ý)', email: '', comment: true, days: 14 }));
});
await step('pending invites', async () => {
  await WS.inviteMember(await M(), parse(WS.inviteInput, { email: 'thuctap@mocxanh.test', role: 'member', projectIds: [String(pTX._id)] }));
  await CL.inviteColleague(await C('khach'), parse(CL.inviteColleagueInput, { projectId: String(pRM._id), name: 'Lương Thảo My', email: 'my.luong@rungmay.example', roles: ['view', 'comment'] }));
});

// ── Platform side ───────────────────────────────────────────────────────────
await step('platform: coupon, leads, note', async () => {
  const fin = await user('taichinh'), root = await user('nentang');
  await BI.createCoupon({ user: fin, requestId: 'seed' }, parse(BI.couponInput, { code: 'TETXANH27', percent: 20, amount: '', planCodes: ['studio', 'agency'], max: 50, perWorkspace: 1, expiresAt: iso(60), note: 'Ưu đãi Tết cho studio mới. Dữ liệu mẫu.' }));
  for (const [n, e, co, msg, utm] of [['Chị Hạnh', 'lienhe1@guest.example', 'Hạnh Ceramics', 'Studio gốm 6 người, muốn khách duyệt mẫu men trên một chỗ thay vì nhắn tin.', 'utm_source=facebook&utm_medium=social&utm_campaign=tet'], ['Anh Phúc', 'lienhe2@guest.example', 'Phúc Motion', 'Bên mình làm phim quảng cáo, cần góp ý theo mốc thời gian trong video.', 'utm_source=google&utm_medium=cpc'], ['Chị Lam', 'lienhe3@guest.example', '', 'Freelancer, hỏi gói cho 1 người có dùng được cổng khách không.', '']] as const)
    await AD.submitContact(parse(AD.contactInput, { name: n, email: e, company: co, message: msg, consent: true, website: '', utm }), '127.0.0.' + (10 + n.length));
  await AD.announce({ user: root, requestId: 'seed' }, parse(AD.announceInput, { kind: 'marketing', title: 'Ra mắt: chốt phương án thay đổi trên điện thoại', body: 'Khách chọn một trong vài phương án giá, hạn và đầu ra; hệ thống lập phạm vi mới và yêu cầu thanh toán nháp.', hours: 336 }));
});

// Queued mail and pushes from the steps above belong to nobody real.
await (await col('jobs')).deleteMany({ workspaceId: W, type: { $in: ['email.notify', 'push.notify'] } });
const { project: projectEvent } = await import('../src/modules/decisions/journal');
for (const e of await (await col('domainEvents')).find({ workspaceId: W }).sort({ occurredAt: 1, _id: 1 }).toArray()) await projectEvent(e.eventId);
await S.insertOne({ _id: MARK, at: new Date() } as any);
console.log('done');
await closeDb();

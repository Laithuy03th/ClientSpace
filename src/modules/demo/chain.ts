import 'server-only';
import { randomToken } from '@/lib/crypto';
import { col, oid, type ObjectId } from '@/lib/db';
import { parse } from '@/lib/validate';
import type { ClientCtx, MemberCtx } from '@/lib/context';
import { ymd } from '@/lib/time';
import * as S from '@/modules/decisions/scope';
import * as O from '@/modules/decisions/offers';
import * as C from '@/modules/decisions/consensus';
import * as L from '@/modules/decisions/release';

const op = () => 'chain_' + randomToken(9).replace(/[^\w]/g, 'x');
/**
 * The decision story on synthetic data, told through the real commands: agreed scope, two opposing comments and the
 * person who settles them, a change with three choices, and a hand-over that says what is missing. Prices, hours and
 * dates are illustrations. Nothing here is money received or a live entitlement.
 */
export async function buildChain(m: () => Promise<MemberCtx>, c: () => Promise<ClientCtx>, o: { projectId: ObjectId; deliverableId: ObjectId; version: number; accept?: boolean; second?: () => Promise<ClientCtx> }) {
  const pid = String(o.projectId), day = (n: number) => ymd(new Date(Date.now() + n * 86_400_000), 'Asia/Ho_Chi_Minh');
  let ctx = await m(); const it = (name: string, x: object = {}) => ({ key: '', name, format: 'Dọc 4:5', quantity: 1, durationSec: null, languages: 'vi', license: 'Đăng và in', ...x });
  const r1 = await S.saveRequirement(ctx, parse(S.requirementInput, { projectId: pid, text: 'Tên sản phẩm đọc được từ xa 2 mét', criteria: 'Chữ tên cao ít nhất 8% chiều cao poster\nTương phản chữ và nền từ 4,5', topic: 'chữ' })), r2 = await S.saveRequirement(ctx, parse(S.requirementInput, { projectId: pid, text: 'Logo khách luôn có mặt', criteria: 'Có logo ở đúng 1 vị trí', topic: 'logo' }));
  await S.saveRequirement(ctx, parse(S.requirementInput, { projectId: pid, text: 'Tổng thể sang trọng hơn', criteria: '', topic: 'cảm quan' }));
  const bid = await S.saveBaseline(ctx, parse(S.baselineInput, { projectId: pid, items: [it('Poster dọc'), it('Bộ nhận diện rút gọn', { format: 'A4' })], requirementIds: [r1, r2], revisionCap: 2, deadline: day(14), notes: 'Gồm tệp in và bản đăng mạng.' })); await S.sendBaseline(ctx, { id: bid });
  const b = (await (await col('scopeBaselines')).findOne({ _id: oid(bid) }))!; await S.decideBaseline(await c(), { id: bid, rev: b.rev, accept: true, confirm: true, note: 'Đúng như đã trao đổi.', opKey: op() });
  // Two people, two wishes about the same spot.
  const { createThread } = await import('@/modules/proofing/review'), say = async (x: ClientCtx, body: string, dx: number) => (await createThread(x, { deliverableId: String(o.deliverableId), versionNumber: o.version, anchor: { type: 'rect', x: 0.56 + dx, y: 0.86, w: 0.2, h: 0.08 }, body, visibility: 'client', opKey: op() })).threadId;
  const a1 = await say(await c(), 'Dòng địa chỉ nên to hơn để khách tìm tới cửa hàng.', 0), a2 = await say(o.second ? await o.second() : await c(), 'Dòng địa chỉ nhỏ lại, nhường chỗ cho ngày mở bán.', 0.03);
  ctx = await m(); const xid = await C.createIssue(ctx, parse(C.issueInput, { deliverableId: String(o.deliverableId), threadIds: [a1, a2], title: 'Cỡ dòng địa chỉ', topic: 'chữ' })); await C.flagConflict(ctx, { id: xid, value: 'confirmed', note: 'Một ý muốn to, một ý muốn nhỏ ở cùng vị trí.' });
  await C.sendPacket(ctx, { id: xid, question: 'Dòng địa chỉ để cỡ nào?', options: [{ label: 'To bằng ngày mở bán', consequence: 'Ngày mở bán bớt nổi' }, { label: 'Nhỏ, thêm mã QR chỉ đường', consequence: 'Cần khách gửi vị trí bản đồ' }], recommendation: 'Nhỏ và thêm mã QR: vẫn tìm được cửa hàng mà ngày mở bán giữ vai chính.', dueAt: day(2) });
  // The client asks for more; three honest choices.
  const base = (await S.activeBaseline(ctx.ws._id, o.projectId))!.items.map((x) => ({ ...x, languages: x.languages.join(', ') })), op1 = (name: string, intent: string, outputs: string, items: object[], fee: string, due: number, x: object = {}) => ({ name, intent, outputs, items, fee, dueAt: day(due), extraRevisions: 0, conditions: 'Chốt trong 5 ngày.', tradeoff: '', work: '', effortLow: '', effortHigh: '', capacityPolicy: 'studio_confirms', capacityNote: 'Đã xem lịch của nhóm.', ...x });
  const oidS = await O.saveOffer(ctx, parse(O.offerInput, { projectId: pid, title: 'Thêm bản cho màn hình và mạng xã hội', ask: 'Cho thêm bản ngang chiếu ở cửa hàng và bản vuông đăng mạng, đổi luôn câu chào.', assumptions: 'Dùng lại hình đã vẽ.', expiresAt: day(7), options: [op1('Giữ lịch', 'keep_date', 'Chỉ thêm bản ngang, giữ câu chào đã duyệt.', [...base, it('Poster ngang', { format: 'Ngang 16:9' })], '2.500.000', 14, { effortLow: '4', effortHigh: '6', tradeoff: 'Chưa có bản vuông.', work: 'Dàn bản ngang' }), op1('Giữ ngân sách', 'keep_budget', 'Thay bộ nhận diện rút gọn bằng bản vuông.', [base[0], it('Poster vuông', { format: 'Vuông 1:1' })], '', 16, { effortLow: '3', effortHigh: '5', tradeoff: 'Bỏ bộ nhận diện rút gọn khỏi phạm vi.', work: 'Dàn bản vuông' }), op1('Làm đầy đủ', 'expand', 'Bản ngang, bản vuông và câu chào mới.', [...base, it('Poster ngang', { format: 'Ngang 16:9' }), it('Poster vuông', { format: 'Vuông 1:1' })], '5.800.000', 20, { effortLow: '9', effortHigh: '13', tradeoff: 'Lùi hạn 6 ngày.', work: 'Dàn bản ngang\nDàn bản vuông\nViết câu chào' })] }));
  await O.classify(ctx, { id: oidS, value: 'out_of_scope', reason: 'Phạm vi r1 chỉ có bản dọc.' }); await O.sendOffer(ctx, { id: oidS });
  if (o.accept) { const f = (await (await col('changeOffers')).findOne({ _id: oid(oidS) }))!; await O.acceptOption(await c(), { id: oidS, rev: f.rev, optionKey: 'A', confirm: true, note: 'Cần kịp màn hình cửa hàng.', opKey: op() }); }
  // A hand-over that is honest about what is missing.
  ctx = await m(); await L.saveBundle(ctx, parse(L.bundleInput, { projectId: pid, title: 'Bàn giao đợt 1', deliverableIds: [String(o.deliverableId)], required: ['rights', 'evidence'], notes: 'Tệp in và bản đăng.' })); await L.declareRights(ctx, parse(L.rightsInput, { projectId: pid, label: 'Hình minh hoạ lá', claimant: 'Studio', source: 'Tự vẽ', license: 'Dùng cho chiến dịch này', channels: 'in, web' }));
  return { baseline: bid, issue: xid, offer: oidS };
}

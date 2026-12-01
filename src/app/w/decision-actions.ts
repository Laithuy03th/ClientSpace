'use server';
import { z } from 'zod';
import * as V from '@/lib/validate';
import { memberAction } from '@/lib/action';
import * as S from '@/modules/decisions/scope';
import * as O from '@/modules/decisions/offers';
import * as A from '@/modules/decisions/authority';
import * as G from '@/modules/decisions/graph';
import * as R from '@/modules/decisions/records';
import * as C from '@/modules/decisions/consensus';
import * as E from '@/modules/decisions/evidence';
import * as X from '@/modules/decisions/scenario';
import * as L from '@/modules/decisions/release';
import * as J from '@/modules/decisions/journal';
import * as K from '@/modules/decisions/campaign';
import * as B from '@/modules/decisions/rules';
import * as T from '@/modules/decisions/translate';
import * as MT from '@/modules/decisions/metrics';
import * as TV from '@/modules/ai/transcribe';
import * as AI from '@/modules/ai/decisions';

const one = z.object({ id: V.id }), at = (ctx: { ws: { slug: string } }, projectId: string, p: string) => '/w/' + ctx.ws.slug + '/projects/' + projectId + p;
// Scope
export const requirementAction = memberAction(S.requirementInput, async function requirement(ctx, i) { await S.saveRequirement(ctx, i); return { message: 'Đã lưu yêu cầu' }; });
export const withdrawRequirementAction = memberAction(z.object({ id: V.id, reason: V.optStr(300) }), async function withdrawRequirement(ctx, i) { await S.withdrawRequirement(ctx, i); return { message: 'Đã gỡ yêu cầu' }; });
export const baselineAction = memberAction(S.baselineInput, async function baseline(ctx, i) { await S.saveBaseline(ctx, i); return { message: 'Đã lưu bản nháp phạm vi' }; });
export const importBaselineAction = memberAction(z.object({ projectId: V.id }), async function importBaseline(ctx, i) { await S.importBaseline(ctx, i); return { message: 'Đã lập nháp từ dự án, chưa ai xác nhận' }; });
export const sendBaselineAction = memberAction(z.object({ id: V.id, cancel: V.bool.optional() }), async function sendBaseline(ctx, i) { await S.sendBaseline(ctx, i); return { message: i.cancel ? 'Đã huỷ bản phạm vi' : 'Đã gửi khách chốt phạm vi' }; });
// Offers
export const offerAction = memberAction(O.offerInput, async function offer(ctx, i) { const id = await O.saveOffer(ctx, i); return { message: 'Đã lưu phương án', redirectTo: at(ctx, i.projectId, '/offers/' + id) }; });
export const classifyAction = memberAction(O.classifyInput, async function classify(ctx, i) { await O.classify(ctx, i); return { message: 'Đã xác nhận phân loại' }; });
export const sendOfferAction = memberAction(z.object({ id: V.id, cancel: V.bool.optional() }), async function sendOffer(ctx, i) { await O.sendOffer(ctx, i); return { message: i.cancel ? 'Đã huỷ phương án' : 'Đã gửi khách chọn' }; });
// Decisions and links
export const ownerAction = memberAction(A.grantInput, async function owner(ctx, i) { await A.setOwner(ctx, i); return { message: 'Đã chỉ định người chốt' }; });
export const revokeGrantAction = memberAction(one, async function revokeGrant(ctx, i) { await A.revokeGrant(ctx, i); return { message: 'Đã thu hồi quyền chốt' }; });
export const edgeAction = memberAction(G.edgeInput, async function edge(ctx, i) { await G.addEdge(ctx, i); return { message: 'Đã tạo liên kết' }; });
export const removeEdgeAction = memberAction(one, async function removeEdge(ctx, i) { await G.removeEdge(ctx, i); return { message: 'Đã gỡ liên kết' }; });
export const decisionAction = memberAction(R.decisionInput, async function decision(ctx, i) { await R.recordInternal(ctx, i); return { message: 'Đã ghi quyết định nội bộ' }; });
// Consensus
export const issueAction = memberAction(C.issueInput, async function issue(ctx, i) { await C.createIssue(ctx, i); return { message: 'Đã gom thành vấn đề' }; });
export const regroupAction = memberAction(z.object({ id: V.id, add: V.ids, remove: V.ids }), async function regroup(ctx, i) { await C.regroup(ctx, i); return { message: 'Đã cập nhật nhóm góp ý' }; });
export const conflictAction = memberAction(C.conflictInput, async function conflict(ctx, i) { await C.flagConflict(ctx, i); return { message: 'Đã cập nhật' }; });
export const packetAction = memberAction(C.packetInput, async function packet(ctx, i) { await C.sendPacket(ctx, i); return { message: 'Đã gửi người chốt' }; });
export const remindIssueAction = memberAction(one, async function remindIssue(ctx, i) { await C.remindIssue(ctx, i); return { message: 'Đã nhắc khách' }; });
export const commitAction = memberAction(C.commitInput, async function commit(ctx, i) { const r = await C.commitFeedback(ctx, i); return { message: r.amends ? 'Đã ghi phần bổ sung' : 'Đã chốt danh sách sửa' }; });
export const sessionAction = memberAction(C.sessionInput, async function session(ctx, i) { await C.saveSession(ctx, i); return { message: 'Đã lưu buổi duyệt' }; });
export const closeSessionAction = memberAction(C.closeSessionInput, async function closeSession(ctx, i) { await C.closeSession(ctx, i); return { message: 'Đã chốt biên bản' }; });
// Evidence
export const claimEvidenceAction = memberAction(E.claimInput, async function claimEvidence(ctx, i) { await E.claim(ctx, i); return { message: 'Đã khai kết quả sửa' }; });
export const confirmEvidenceAction = memberAction(E.confirmInput, async function confirmEvidence(ctx, i) { await E.confirm(ctx, i); return { message: 'Đã ghi kết quả kiểm' }; });
export const suggestEvidenceAction = memberAction(E.suggestInput, async function suggestEvidence(ctx, i) { const r = await E.suggest(ctx, i); return { message: r.note }; });
export const textEvidenceAction = memberAction(E.textInput, async function textEvidence(ctx, i) { const r = await E.textCheck(ctx, i); return { message: r.note }; });
// Scenario
export const scenarioAction = memberAction(X.scenarioInput, async function scenario(ctx, i) { const id = await X.run(ctx, i); return { message: 'Đã tính kịch bản', redirectTo: at(ctx, i.projectId, '/scenario?s=' + id) }; });
export const applyScenarioAction = memberAction(X.applyInput, async function applyScenario(ctx, i) { await X.applyScenario(ctx, i); return { message: 'Đã chép vào bản nháp phương án' }; });
export const dryRunAction = memberAction(X.dryInput, async function dryRun(ctx, i) { return { data: await X.dryRun(ctx, i) }; }, { noRevalidate: true });
export const applyDryAction = memberAction(X.dryInput, async function applyDry(ctx, i) { return { message: 'Đã áp dụng ' + (await X.applyDry(ctx, i)) + ' việc' }; });
// Release
export const bundleAction = memberAction(L.bundleInput, async function bundle(ctx, i) { const id = await L.saveBundle(ctx, i); return { message: 'Đã lưu gói bàn giao', redirectTo: at(ctx, i.projectId, '/release/' + id) }; });
export const publishReleaseAction = memberAction(L.publishInput, async function publishRelease(ctx, i) { await L.publish(ctx, i); return { message: 'Đã phát hành gói' }; });
export const cancelBundleAction = memberAction(one, async function cancelBundle(ctx, i) { await L.cancelBundle(ctx, i); return { message: 'Đã huỷ bản nháp' }; });
export const releaseOnlyAction = memberAction(z.object({ projectId: V.id, on: V.bool }), async function releaseOnly(ctx, i) { await L.setReleaseOnly(ctx, i); return { message: i.on ? 'Tệp gốc chỉ giao qua gói' : 'Tệp gốc giao theo từng sản phẩm' }; });
export const rightsAction = memberAction(L.rightsInput, async function rights(ctx, i) { await L.declareRights(ctx, i); return { message: 'Đã lưu khai báo quyền' }; });
export const revokeRightsAction = memberAction(one, async function revokeRights(ctx, i) { await L.revokeRights(ctx, i); return { message: 'Đã gỡ khai báo' }; });
// Campaign
export const campaignAction = memberAction(K.campaignInput, async function campaign(ctx, i) { await K.saveCampaign(ctx, i); return { message: 'Đã lưu chiến dịch' }; });
export const cellAction = memberAction(K.cellInput, async function cell(ctx, i) { await K.saveCell(ctx, i); return { message: 'Đã lưu ô' }; });
export const componentAction = memberAction(K.componentInput, async function component(ctx, i) { await K.saveComponent(ctx, i); return { message: 'Đã lưu thành phần chung' }; });
export const impactAction = memberAction(K.impactInput, async function impact(ctx, i) { const r = await K.applyImpact(ctx, i); return { message: 'Đã mở lại ' + r.reopened + ' sản phẩm để duyệt' }; });
export const batchAction = memberAction(K.batchInput, async function batch(ctx, i) { const r = await K.batchReview(ctx, i); return { message: 'Đã gửi duyệt ' + r.filter((x) => x.ok).length + '/' + r.length + ' ô', data: r }; });
export const branchAction = memberAction(K.branchInput, async function branch(ctx, i) { await K.chooseBranch(ctx, i); return { message: 'Đã chọn phương án thử nghiệm' }; });
// Rules
export const ruleAction2 = memberAction(B.ruleInput, async function rule2(ctx, i) { await B.proposeRule(ctx, i); return { message: 'Đã đề xuất quy tắc, chờ khách xác nhận' }; });
export const ruleImpactAction = memberAction(z.object({ id: V.id }), async function ruleImpact(ctx, i) { const r = await B.previewImpact(ctx, i); return { message: r.rows.length + ' sản phẩm cần xem lại' }; });
export const applyRuleImpactAction = memberAction(B.applyImpactInput, async function applyRuleImpact(ctx, i) { const n = await B.applyImpact(ctx, i); return { message: 'Đã tạo ' + n + ' việc rà lại' }; });
// Other
export const translateAction = memberAction(T.translateInput, async function translate(ctx, i) { await T.saveTranslation(ctx, i); return { message: 'Đã lưu bản dịch' }; });
export const whyAction = memberAction(z.object({ projectId: V.id, q: V.str(300, 5) }), async function why(ctx, i) { return { data: await AI.why(ctx, i) }; }, { noRevalidate: true });
export const conflictAssistAction = memberAction(z.object({ deliverableId: V.id }), async function conflictAssist(ctx, i) { return { data: await AI.conflicts(ctx, i) }; }, { noRevalidate: true });
export const ruleHintsAction = memberAction(z.object({ projectId: V.id, text: V.str(2000, 5) }), async function ruleHints(ctx, i) { return { data: await AI.ruleHints(ctx, i) }; }, { noRevalidate: true });
export const aiMemoryAction = memberAction(z.object({ orgId: V.id, on: V.bool }), async function aiMemory(ctx, i) { await AI.setAiMemory(ctx, i); return { message: i.on ? 'Đã bật bộ nhớ AI cho khách này' : 'Đã tắt bộ nhớ AI cho khách này' }; });
export const valueAction = memberAction(MT.valueInput, async function value(ctx, i) { await MT.confirmValue(ctx, i); return { message: 'Đã lưu xác nhận' }; });
export const cohortAction = memberAction(MT.cohortInput, async function cohort(ctx, i) { await MT.setCohort(ctx, i); return { message: 'Đã ghi câu hỏi và khoảng theo dõi' }; });
export const cohortClearAction = memberAction(z.object({}), async function cohortClear(ctx) { await MT.setCohort(ctx, null); return { message: 'Đã xoá' }; });
export const reuseAction = memberAction(z.object({ deliverableId: V.id, channel: V.optStr(40), region: V.optStr(40) }), async function reuse(ctx, i) { const r = await K.reuseCheck(ctx, i.deliverableId, i); return { message: r.state === 'declared_ok' ? 'Theo khai báo thì dùng được' : r.why.join(' ') }; });
export const voiceTextAction = memberAction(z.object({ commentId: V.id, lang: z.enum(['vi', 'en']), consent: V.bool }), async function voiceText(ctx, i) { await TV.transcribeVoice(ctx, i); return { message: 'Đã gỡ lời, hãy đọc lại' }; });
export const replayAction = memberAction(z.object({ projectId: V.id, apply: V.bool.optional() }), async function replay(ctx, i) { const r = await J.replayCheck(ctx, i); return { message: r.same && r.matchesState ? 'Khớp ' + r.events + ' sự kiện' : 'Không khớp, xem chi tiết', data: r }; });
export const traceAction = memberAction(z.object({ operationId: V.str(60) }), async function trace(ctx, i) { return { data: await J.trace(ctx, i) }; }, { noRevalidate: true });

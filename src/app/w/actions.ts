'use server';
import { z } from 'zod';
import * as V from '@/lib/validate';
import { fail } from '@/lib/errors';
import { memberAction, userAction } from '@/lib/action';
import * as W from '@/modules/workspaces/service';
import * as C from '@/modules/clients/service';
import * as P from '@/modules/projects/service';
import * as Q from '@/modules/requests/service';
import * as M from '@/modules/media/service';
import * as QU from '@/modules/quotes/service';
import * as I from '@/modules/invoices/service';
import * as B from '@/modules/billing/service';
import * as T from '@/modules/time/service';
import * as N from '@/modules/ops/integrations';
import * as RP from '@/modules/reporting/service';
import * as AD from '@/modules/admin/service';
import * as AI from '@/modules/ai/service';
import * as SH from '@/modules/growth/showcase';
import * as IN from '@/modules/growth/insights';
import { col } from '@/lib/db';

const one = z.object({ id: V.id });
const mailNote = (m: string) => (m === 'sent' ? 'Đã gửi email mời.' : m === 'already' ? 'Người này đã tham gia, quyền dự án đã được mở.' : 'Email chưa gửi được từ hệ thống này. Hãy sao chép link và gửi trực tiếp.');

// ── Workspace ───────────────────────────────────────────────────────────────
export const createWorkspaceAction = userAction(W.createWorkspaceInput, async function createWorkspace(a, i) { const ws = await W.createWorkspace(a.user, i); return { message: 'Đã tạo ' + ws.name, redirectTo: '/w/' + ws.slug }; });
export const showcaseAction = memberAction(SH.showcaseInput, async function showcase(ctx, i) { await SH.saveShowcase(ctx, i); return { message: 'Đã lưu trang giới thiệu' }; });
export const nudgeAction = memberAction(IN.nudgeInput, async function nudge(ctx, i) { await IN.nudge(ctx, i); return { message: 'Đã nhắc khách' }; });
export const sampleAction = memberAction(z.object({}), async function sample(ctx) { const { createSample } = await import('@/modules/growth/sample'); return { message: 'Đã tạo dự án mẫu', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + (await createSample(ctx)) }; }, { limit: [5, 3_600_000] });
export const rescheduleAction = memberAction(P.rescheduleInput, async function reschedule(ctx, i) { const hit = await P.rescheduleTask(ctx, i); return { message: hit.length ? 'Đã dời hạn. Kiểm tra việc liên quan: ' + hit.slice(0, 3).join(', ') : 'Đã dời hạn' }; });
export const dismissOnboardingAction = memberAction(z.object({}), async function dismissOnboarding(ctx) { await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { 'onboarding.dismissed': true } }); });
export const generalAction = memberAction(W.generalInput, async function general(ctx, i) { await W.updateGeneral(ctx, i); return { message: 'Đã lưu' }; });
export const policyAction = memberAction(W.policyInput, async function policy(ctx, i) { await W.updatePolicies(ctx, i); return { message: 'Đã lưu chính sách' }; });
export const bankAction = memberAction(W.bankInput, async function bank(ctx, i) { await W.updateBank(ctx, i); return { message: 'Đã lưu tài khoản nhận tiền' }; });
export const brandingAction = memberAction(W.brandingInput, async function branding(ctx, i) { await W.updateBranding(ctx, i); return { message: 'Đã lưu thương hiệu' }; });
export const inviteMemberAction = memberAction(W.inviteInput, async function inviteMember(ctx, i) { const r = await W.inviteMember(ctx, i); return { message: mailNote(r.mail), data: { url: r.url } }; });
export const resendInviteAction = memberAction(one, async function resendInvite(ctx, i) { const r = await W.resendInvite(ctx, i); return { message: 'Đã tạo link mới. ' + mailNote(r.mail), data: { url: r.url } }; });
export const revokeInviteAction = memberAction(one, async function revokeInvite(ctx, i) { await W.revokeInvite(ctx, i); return { message: 'Đã thu hồi lời mời' }; });
export const memberUpdateAction = memberAction(W.memberInput, async function memberUpdate(ctx, i) { await W.updateMember(ctx, i); return { message: 'Đã lưu thành viên' }; });
export const memberStatusAction = memberAction(W.memberStatusInput, async function memberStatus(ctx, i) { await W.setMemberStatus(ctx, i); return { message: 'Đã cập nhật' }; });
export const nominateOwnerAction = memberAction(z.object({ userId: V.id }), async function nominateOwner(ctx, i) { await W.nominateOwner(ctx, i); return { message: 'Đã gửi đề nghị. Quyền chỉ chuyển khi người đó chấp nhận.' }; }, { fresh: true });
export const respondOwnerAction = memberAction(z.object({ accept: V.bool }), async function respondOwner(ctx, i) { await W.respondOwner(ctx, i); return { message: i.accept ? 'Bạn đã là chủ sở hữu' : 'Đã từ chối' }; }, { fresh: true });
export const wsStateAction = memberAction(z.object({ op: z.enum(['archive', 'restore', 'close', 'cancel_close']), confirm: V.optStr(80) }), async function wsState(ctx, i) { await W.setWorkspaceState(ctx, i); return { message: 'Đã cập nhật trạng thái workspace' }; }, { fresh: true, readOnlyOk: true });
export const groupAction = memberAction(W.groupInput, async function group(ctx, i) { await W.saveGroup(ctx, i); return { message: 'Đã lưu nhóm' }; });
export const groupDeleteAction = memberAction(one, async function groupDelete(ctx, i) { await W.deleteGroup(ctx, i); return { message: 'Đã xoá nhóm' }; });
export const roleAction = memberAction(W.customRoleInput, async function role(ctx, i) { await W.saveCustomRole(ctx, i); return { message: 'Đã lưu vai trò' }; });
export const roleDeleteAction = memberAction(one, async function roleDelete(ctx, i) { await W.deleteCustomRole(ctx, i); return { message: 'Đã xoá vai trò' }; });

// ── Clients & leads ────────────────────────────────────────────────────────
export const createOrgAction = memberAction(C.orgInput, async function createOrg(ctx, i) { const id = await C.createOrg(ctx, i); return { message: 'Đã thêm khách hàng', redirectTo: '/w/' + ctx.ws.slug + '/clients/' + id }; });
export const updateOrgAction = memberAction(C.orgInput.extend({ id: V.id }), async function updateOrg(ctx, i) { await C.updateOrg(ctx, i); return { message: 'Đã lưu khách hàng' }; });
export const archiveOrgAction = memberAction(z.object({ id: V.id, restore: V.bool }), async function archiveOrg(ctx, i) { await C.archiveOrg(ctx, i); return { message: i.restore ? 'Đã khôi phục' : 'Đã lưu trữ khách hàng' }; });
export const addContactAction = memberAction(C.contactInput, async function addContact(ctx, i) { await C.addContact(ctx, i); return { message: 'Đã thêm liên hệ' }; });
export const updateContactAction = memberAction(C.contactUpdate, async function updateContact(ctx, i) { await C.updateContact(ctx, i); return { message: 'Đã lưu liên hệ' }; });
export const eraseContactAction = memberAction(one, async function eraseContact(ctx, i) { await C.eraseContact(ctx, i); return { message: 'Đã xoá thông tin liên hệ' }; }, { fresh: true });
export const revokeContactAction = memberAction(one, async function revokeContact(ctx, i) { await C.revokeContact(ctx, i); return { message: 'Đã thu hồi quyền truy cập' }; });
export const inviteContactAction = memberAction(C.clientInviteInput, async function inviteContact(ctx, i) { const r = await C.inviteContact(ctx, i); return { message: mailNote(r.mail), data: { url: r.url } }; });
export const accessAction = memberAction(C.accessInput, async function access(ctx, i) { await C.setAccess(ctx, i); return { message: i.remove ? 'Đã gỡ quyền' : 'Đã cập nhật quyền' }; });
export const noteAction = memberAction(C.noteInput, async function note(ctx, i) { await C.addNote(ctx, i); return { message: 'Đã lưu ghi chú nội bộ' }; });
export const noteDeleteAction = memberAction(one, async function noteDelete(ctx, i) { await C.deleteNote(ctx, i); return { message: 'Đã xoá ghi chú' }; });
export const brandKitAction = memberAction(C.brandKitInput, async function brandKit(ctx, i) { await C.saveBrandKit(ctx, i); return { message: 'Đã lưu phiên bản brand kit mới' }; });
export const leadAction = memberAction(C.leadInput, async function lead(ctx, i) { await C.saveLead(ctx, i); return { message: 'Đã lưu lead' }; });
export const convertLeadAction = memberAction(one, async function convertLead(ctx, i) { const id = await C.convertLead(ctx, i); return { message: 'Đã chuyển thành khách hàng', redirectTo: '/w/' + ctx.ws.slug + '/clients/' + id }; });

// ── Projects ────────────────────────────────────────────────────────────────
export const createProjectAction = memberAction(P.createProjectInput, async function createProject(ctx, i) { const p = await P.createProject(ctx, i); return { message: 'Đã tạo dự án', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + p._id }; });
export const updateProjectAction = memberAction(P.updateProjectInput, async function updateProject(ctx, i) { await P.updateProject(ctx, i); return { message: 'Đã lưu dự án' }; });
export const projectStatusAction = memberAction(P.statusInput, async function projectStatus(ctx, i) { await P.setProjectStatus(ctx, i); return { message: 'Đã chuyển sang “' + P.STATUS_LABEL[i.status] + '”' }; });
export const copyProjectAction = memberAction(z.object({ id: V.id, name: V.str(120, 2) }), async function copyProject(ctx, i) { const p = await P.copyProject(ctx, i); return { message: 'Đã sao chép cấu trúc dự án', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + p._id }; });
export const projectMemberAction = memberAction(P.projectMemberInput, async function projectMember(ctx, i) { await P.setProjectMember(ctx, i); return { message: 'Đã cập nhật nhóm dự án' }; });
export const milestoneAction = memberAction(P.milestoneInput, async function milestone(ctx, i) { await P.saveMilestone(ctx, i); return { message: 'Đã lưu mốc' }; });
export const toggleMilestoneAction = memberAction(z.object({ id: V.id, done: V.bool }), async function toggleMilestone(ctx, i) { await P.toggleMilestone(ctx, i); return { message: i.done ? 'Đã hoàn thành mốc' : 'Đã mở lại mốc' }; });
export const deleteMilestoneAction = memberAction(one, async function deleteMilestone(ctx, i) { await P.deleteMilestone(ctx, i); return { message: 'Đã xoá mốc' }; });
export const taskAction = memberAction(P.taskInput, async function task(ctx, i) { await P.saveTask(ctx, i); return { message: i.id ? 'Đã lưu việc' : 'Đã thêm việc' }; });
export const moveTaskAction = memberAction(P.moveInput, async function moveTask(ctx, i) { return { data: await P.moveTask(ctx, i) }; });
export const checkAction = memberAction(z.object({ id: V.id, item: V.str(20), done: V.bool }), async function check(ctx, i) { await P.toggleCheck(ctx, i); });
export const deleteTaskAction = memberAction(one, async function deleteTask(ctx, i) { await P.deleteTask(ctx, i); return { message: 'Đã xoá việc' }; });
export const depsAction = memberAction(z.object({ id: V.id, blockedBy: V.ids }), async function deps(ctx, i) { const r = await P.setDependencies(ctx, i); return { message: r.warning || 'Đã lưu phụ thuộc' }; });
export const bulkAction = memberAction(P.bulkInput, async function bulk(ctx, i) { const r = await P.bulkTasks(ctx, i); const bad = r.filter((x) => !x.ok); return { message: 'Đã cập nhật ' + (r.length - bad.length) + '/' + r.length + ' việc' + (bad.length ? '. ' + bad[0].message : ''), data: r }; });
export const viewAction = memberAction(P.viewInput, async function view(ctx, i) { await P.saveView(ctx, i); return { message: 'Đã lưu bộ lọc' }; });
export const viewDeleteAction = memberAction(one, async function viewDelete(ctx, i) { await P.deleteView(ctx, i); });
export const customFieldAction = memberAction(P.customFieldInput, async function customField(ctx, i) { await P.addCustomField(ctx, i); return { message: 'Đã thêm trường' }; });
export const customFieldDeleteAction = memberAction(one, async function customFieldDelete(ctx, i) { await P.deleteCustomField(ctx, i); return { message: 'Đã xoá trường' }; });
export const projectCustomAction = memberAction(z.object({ id: V.id, custom: z.record(z.string().max(40), z.string().max(300)) }), async function projectCustom(ctx, i) { await P.setProjectCustom(ctx, i); return { message: 'Đã lưu' }; });
export const templateAction = memberAction(P.saveTemplateInput, async function template(ctx, i) { await P.saveAsTemplate(ctx, i); return { message: 'Đã lưu mẫu dự án' }; });
export const templateDeleteAction = memberAction(one, async function templateDelete(ctx, i) { await P.deleteTemplate(ctx, i); return { message: 'Đã gỡ mẫu' }; });
export const deliverableAction = memberAction(P.deliverableInput, async function deliverable(ctx, i) { const id = await P.saveDeliverable(ctx, i); return i.id ? { message: 'Đã lưu sản phẩm' } : { message: 'Đã thêm sản phẩm', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + i.projectId + '/d/' + id }; });
export const deleteDeliverableAction = memberAction(one, async function deleteDeliverable(ctx, i) { await P.deleteDeliverable(ctx, i); return { message: 'Đã xoá sản phẩm' }; });
export const checklistAction = memberAction(z.object({ projectId: V.id, key: V.str(20), done: V.bool }), async function checklist(ctx, i) { await P.toggleProjectCheck(ctx, i); });

// ── Requests, services, forms ──────────────────────────────────────────────
export const reqDraftAction = memberAction(Q.draftInput, async function reqDraft(ctx, i) { return { data: { id: await Q.saveDraft(ctx, i) } }; }, { noRevalidate: true });
export const reqSubmitAction = memberAction(one, async function reqSubmit(ctx, i) { await Q.submitRequest(ctx, i); return { message: 'Đã gửi yêu cầu', redirectTo: '/w/' + ctx.ws.slug + '/requests/' + i.id }; });
export const reqTransitionAction = memberAction(Q.transitionInput, async function reqTransition(ctx, i) { await Q.transition(ctx, i); return { message: 'Yêu cầu: ' + Q.REQUEST_LABEL[i.to] }; });
export const reqAssignAction = memberAction(Q.assignInput, async function reqAssign(ctx, i) { await Q.assignRequest(ctx, i); return { message: 'Đã lưu phân công' }; });
export const reqCheckAction = memberAction(z.object({ id: V.id, index: V.int(0, 30), done: V.bool }), async function reqCheck(ctx, i) { await Q.setBriefCheck(ctx, i); });
export const reqReorderAction = memberAction(z.object({ id: V.id, before: V.optId }), async function reqReorder(ctx, i) { await Q.reorder(ctx, i); });
export const reqConvertAction = memberAction(z.object({ id: V.id, projectId: V.optId }), async function reqConvert(ctx, i) { const pid = await Q.requestToProject(ctx, i); return { message: 'Đã tạo từ yêu cầu', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + pid }; });
export const serviceAction = memberAction(Q.serviceInput, async function service(ctx, i) { await Q.saveService(ctx, i); return { message: 'Đã lưu dịch vụ' }; });
export const formAction = memberAction(Q.formInput, async function form(ctx, i) { await Q.saveForm(ctx, i); return { message: 'Đã lưu phiên bản mẫu brief mới', redirectTo: '/w/' + ctx.ws.slug + '/settings/forms' }; });

// ── Media ───────────────────────────────────────────────────────────────────
export const assetEditAction = memberAction(M.assetEditInput, async function assetEdit(ctx, i) { await M.editAsset(ctx, i); return { message: 'Đã lưu tệp' }; });
export const assetDeleteAction = memberAction(one, async function assetDelete(ctx, i) { await M.deleteAsset(ctx, i); return { message: 'Đã chuyển vào thùng rác' }; });
export const assetRestoreAction = memberAction(one, async function assetRestore(ctx, i) { await M.restoreAsset(ctx, i); return { message: 'Đã khôi phục tệp' }; });

// ── Quotes, change requests, invoices ──────────────────────────────────────
export const quoteAction = memberAction(QU.quoteInput, async function quote(ctx, i) { const id = await QU.saveQuote(ctx, i); return { message: 'Đã lưu báo giá', redirectTo: '/w/' + ctx.ws.slug + '/quotes/' + id }; });
export const quoteSendAction = memberAction(one, async function quoteSend(ctx, i) { await QU.sendQuote(ctx, i); return { message: 'Đã gửi báo giá cho khách' }; });
export const quoteConvertAction = memberAction(one, async function quoteConvert(ctx, i) { const id = await QU.convertQuote(ctx, i); return { message: 'Đã tạo dự án và các đợt thanh toán nháp', redirectTo: '/w/' + ctx.ws.slug + '/projects/' + id }; });
export const quoteTemplateAction = memberAction(QU.quoteTplInput, async function quoteTemplate(ctx, i) { await QU.saveQuoteTemplate(ctx, i); return { message: 'Đã lưu mẫu báo giá' }; });
export const crAction = memberAction(QU.crInput, async function cr(ctx, i) { await QU.saveChangeRequest(ctx, i); return { message: 'Đã lưu phát sinh' }; });
export const crSendAction = memberAction(z.object({ id: V.id, cancel: V.bool.optional() }), async function crSend(ctx, i) { await QU.sendCr(ctx, i); return { message: i.cancel ? 'Đã huỷ phát sinh' : 'Đã gửi phát sinh cho khách' }; });
export const invoiceAction = memberAction(I.invoiceMeta.extend(QU.pricingInput.shape), async function invoice(ctx, i) { const id = await I.saveInvoice(ctx, i, QU.toPricing(i)); return { message: 'Đã lưu yêu cầu thanh toán', redirectTo: '/w/' + ctx.ws.slug + '/invoices/' + id }; });
export const invoiceIssueAction = memberAction(one, async function invoiceIssue(ctx, i) { await I.issueInvoice(ctx, i); return { message: 'Đã phát hành' }; });
export const invoiceVoidAction = memberAction(z.object({ id: V.id, reason: V.optStr(300) }), async function invoiceVoid(ctx, i) { await I.voidInvoice(ctx, i); return { message: 'Đã huỷ yêu cầu thanh toán' }; });
export const paymentConfirmAction = memberAction(I.confirmInput, async function paymentConfirm(ctx, i) { const r = await I.confirmPayment(ctx, i); return { message: r.unallocated ? 'Đã ghi nhận. Còn dư chưa phân bổ.' : 'Đã ghi nhận tiền về' }; });
export const paymentRejectAction = memberAction(z.object({ paymentId: V.id, reason: V.optStr(300) }), async function paymentReject(ctx, i) { await I.rejectPayment(ctx, i); return { message: 'Đã trả lại để khách kiểm tra' }; });
export const allocateAction = memberAction(I.allocateInput, async function allocate(ctx, i) { await I.allocate(ctx, i); return { message: 'Đã phân bổ' }; });
export const adjustAction = memberAction(I.adjustInput, async function adjust(ctx, i) { await I.requestAdjustment(ctx, i); return { message: i.type === 'credit' ? 'Đã ghi giảm' : 'Đã tạo yêu cầu hoàn tiền (chưa hoàn)' }; });
export const refundSettleAction = memberAction(I.refundConfirmInput, async function refundSettle(ctx, i) { await I.settleRefund(ctx, i); return { message: i.confirm ? 'Đã ghi nhận hoàn tiền' : 'Đã bỏ yêu cầu hoàn' }; }, { fresh: true });
export const recurringAction = memberAction(I.recurringInput, async function recurring(ctx, i) { await I.makeRecurring(ctx, i); return { message: 'Đã lên lịch tạo nháp định kỳ' }; });
export const recurringStopAction = memberAction(one, async function recurringStop(ctx, i) { await I.stopRecurring(ctx, i); return { message: 'Đã dừng' }; });

// ── SaaS plan ───────────────────────────────────────────────────────────────
export const trialAction = memberAction(B.trialInput, async function trial(ctx, i) { await B.startTrial(ctx, i); return { message: 'Đã bắt đầu dùng thử' }; });
export const orderAction = memberAction(B.orderInput, async function order(ctx, i) { const id = await B.createOrder(ctx, i); return { redirectTo: '/w/' + ctx.ws.slug + '/settings/billing/' + id }; });
export const orderPaidAction = memberAction(z.object({ id: V.id, note: V.optStr(300) }), async function orderPaid(ctx, i) { await B.claimOrderPaid(ctx, i); return { message: 'Đã báo chuyển khoản. Gói kích hoạt sau khi đối soát.' }; });
export const orderCancelAction = memberAction(one, async function orderCancel(ctx, i) { await B.cancelOrder(ctx, i); return { message: 'Đã huỷ đơn' }; });
export const downgradeAction = memberAction(z.object({ planCode: V.str(20) }), async function downgrade(ctx, i) { await B.scheduleDowngrade(ctx, i); return { message: 'Đã hẹn đổi gói khi hết kỳ' }; });
export const cancelPlanAction = memberAction(z.object({ cancel: V.bool }), async function cancelPlan(ctx, i) { await B.setCancel(ctx, i); return { message: i.cancel ? 'Gói sẽ dừng khi hết kỳ' : 'Đã bỏ yêu cầu dừng gói' }; });

// ── Time, retainers ────────────────────────────────────────────────────────
export const rateAction = memberAction(T.rateInput, async function rate(ctx, i) { await T.setRate(ctx, i); return { message: 'Đã lưu đơn giá, áp dụng cho giờ ghi từ nay' }; });
export const timerStartAction = memberAction(T.startInput, async function timerStart(ctx, i) { await T.startTimer(ctx, i); return { message: 'Đồng hồ đang chạy' }; });
export const timerStopAction = memberAction(z.object({ discard: V.bool }), async function timerStop(ctx, i) { const m = await T.stopTimer(ctx, i); return { message: i.discard ? 'Đã bỏ' : 'Đã ghi ' + m + ' phút' }; });
export const entryAction = memberAction(T.entryInput, async function entry(ctx, i) { await T.saveEntry(ctx, i); return { message: 'Đã lưu giờ' }; });
export const entryDeleteAction = memberAction(one, async function entryDelete(ctx, i) { await T.deleteEntry(ctx, i); return { message: 'Đã xoá giờ' }; });
export const weekSubmitAction = memberAction(z.object({ week: V.dateStr, withdraw: V.bool.optional() }), async function weekSubmit(ctx, i) { await T.submitWeek(ctx, i); return { message: i.withdraw ? 'Đã rút lại' : 'Đã gửi duyệt' }; });
export const weekDecideAction = memberAction(T.decideWeekInput, async function weekDecide(ctx, i) { await T.decideWeek(ctx, i); return { message: i.approve ? 'Đã duyệt giờ' : 'Đã trả lại' }; });
export const billTimeAction = memberAction(T.billTimeInput, async function billTime(ctx, i) { const id = await T.billTime(ctx, i); return { message: 'Đã tạo nháp từ giờ làm', redirectTo: '/w/' + ctx.ws.slug + '/invoices/' + id }; });
export const retainerAction = memberAction(T.retainerInput, async function retainer(ctx, i) { await T.createRetainer(ctx, i); return { message: 'Đã tạo retainer' }; });
export const spendAction = memberAction(T.spendInput, async function spend(ctx, i) { await T.spend(ctx, i); return { message: 'Đã trừ số dư' }; });
export const creditAction = memberAction(T.creditInput, async function credit(ctx, i) { await T.addCredits(ctx, i); return { message: 'Đã cập nhật credit' }; });

// ── Reports, automation, API, support ──────────────────────────────────────
export const scheduleAction = memberAction(RP.scheduleInput, async function schedule(ctx, i) { await RP.scheduleReport(ctx, i); return { message: 'Đã đặt báo cáo định kỳ' }; });
export const scheduleStopAction = memberAction(one, async function scheduleStop(ctx, i) { await RP.stopReport(ctx, i); return { message: 'Đã dừng báo cáo' }; });
export const ruleAction = memberAction(N.ruleInput, async function rule(ctx, i) { await N.saveRule(ctx, i); return { message: 'Đã thêm quy tắc' }; });
export const ruleSetAction = memberAction(z.object({ id: V.id, op: z.enum(['pause', 'resume', 'delete']) }), async function ruleSet(ctx, i) { await N.setRule(ctx, i); return { message: 'Đã cập nhật quy tắc' }; });
export const webhookAction = memberAction(N.webhookInput, async function webhook(ctx, i) { return { message: 'Đã thêm webhook', data: { secret: await N.createWebhook(ctx, i) } }; }, { fresh: true });
export const webhookSetAction = memberAction(z.object({ id: V.id, op: z.enum(['pause', 'resume', 'delete']) }), async function webhookSet(ctx, i) { await N.setWebhook(ctx, i); return { message: 'Đã cập nhật webhook' }; });
export const apiKeyAction = memberAction(N.apiKeyInput, async function apiKey(ctx, i) { return { message: 'Đã tạo khoá', data: { secret: await N.createApiKey(ctx, i) } }; }, { fresh: true });
export const apiKeyRevokeAction = memberAction(one, async function apiKeyRevoke(ctx, i) { await N.revokeApiKey(ctx, i); return { message: 'Đã thu hồi khoá' }; });
export const supportGrantAction = memberAction(AD.grantInput, async function supportGrant(ctx, i) { await AD.grantSupport(ctx, i); return { message: 'Đã cho phép hỗ trợ truy cập có thời hạn' }; }, { fresh: true });
export const supportRevokeAction = memberAction(one, async function supportRevoke(ctx, i) { await AD.revokeSupport(ctx, i); return { message: 'Đã thu hồi quyền hỗ trợ' }; });
export const aiSummaryAction = memberAction(z.object({ deliverableId: V.id, number: V.int(1) }), async function aiSummary(ctx, i) { return { data: await AI.summarizeFeedback(ctx, i) }; }, { noRevalidate: true });
export const aiBriefAction = memberAction(z.object({ id: V.id }), async function aiBrief(ctx, i) { return { data: await AI.briefQuestions(ctx, i) }; }, { noRevalidate: true });
export const aiProgressAction = memberAction(z.object({ projectId: V.id }), async function aiProgress(ctx, i) { return { data: await AI.progressDraft(ctx, i) }; }, { noRevalidate: true });
export const aiAskAction = memberAction(z.object({ q: V.str(300, 3) }), async function aiAsk(ctx, i) { return { data: await AI.ask(ctx, i) }; }, { noRevalidate: true });
export const aiAcceptAction = memberAction(z.object({ id: V.id, accept: V.bool }), async function aiAccept(ctx, i) { await AI.resolveDraft(ctx, i); return { message: i.accept ? 'Đã tạo việc từ bản nháp' : 'Đã bỏ bản nháp' }; });
export const exportGuardAction = memberAction(z.object({}), async function exportGuard(ctx) { if (!ctx.perms.has('export.run')) fail('FORBIDDEN'); }, { fresh: true, readOnlyOk: true });

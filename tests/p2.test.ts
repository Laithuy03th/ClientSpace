import { beforeAll, describe, expect, it } from 'vitest';
import { addClient, addMember, boot, code, col, key, mctx, mkProject, mkReview, mkStudio, mkUser, oid, projectMember, setPlan, userOf, wsOf } from './helpers';
import * as P from '@/modules/projects/service';
import * as R from '@/modules/reporting/service';
import * as T from '@/modules/time/service';
import * as Q from '@/modules/quotes/service';
import * as Adm from '@/modules/admin/service';
import * as Auth from '@/modules/auth/service';
import { brandFor, render } from '@/modules/notifications/email';
import { HANDLERS } from '@/modules/ops/handlers';
import { notify } from '@/modules/ops/events';
import { revokeContact } from '@/modules/clients/service';

beforeAll(boot);
const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
describe('remaining P1 rules', () => {
  it('QUO-02 quote templates are versioned and a quote keeps what it was made from', async () => {
    const A = await mkStudio('Qt'), p = await mkProject(A.ctx), o = p.o;
    const base = { id: null, orgId: String(p.orgId), title: 'Gói ra mắt', scope: 'Poster', timeline: '3 tuần', terms: 'Điều khoản 1', revisionCap: 2, validUntil: day(10), schedule: [{ label: 'Cọc', percent: '50', dueDays: 3 }, { label: 'Cuối', percent: '50', dueDays: 7 }], lines: [{ description: 'Poster', qty: '1', unit: '4.000.000' }], discountType: 'none', discountValue: '', taxPercent: '0', currency: 'VND' } as any;
    const q1 = await Q.saveQuote(o, base); await Q.saveQuoteTemplate(o, { quoteId: String(q1), name: 'Mẫu', rootId: null }); const t1 = (await (await col('quoteTemplates')).findOne({ workspaceId: A.ws._id }))!;
    const q2 = await Q.saveQuote(o, { ...base, terms: 'Điều khoản 2' }); await Q.saveQuoteTemplate(o, { quoteId: String(q2), name: 'Mẫu', rootId: String(t1.rootId) });
    const ts = await (await col('quoteTemplates')).find({ workspaceId: A.ws._id }).sort({ version: 1 }).toArray(); expect(ts.map((t) => [t.version, t.current, t.body.terms])).toEqual([[1, false, 'Điều khoản 1'], [2, true, 'Điều khoản 2']]); expect(ts[0].body.schedule).toHaveLength(2);
    expect((await (await col('quotes')).findOne({ _id: oid(String(q1)) }))!.terms).toBe('Điều khoản 1');
  });
  it('QUO-08 work cannot start until the agreed checklist is complete', async () => {
    const A = await mkStudio('Ob'); await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { 'policies.requireOnboarding': true } });
    const o0 = await mctx(A.owner, A.ws), p = await mkProject(o0), c = await addClient(p.o, p.orgId, [p.project._id], ['view', 'comment']), id = String(p.project._id), o = await mctx(A.owner, A.ws);
    const list = (await (await col('projects')).findOne({ _id: p.project._id }))!.checklist; expect(list.length).toBe(4); expect(await code(P.setProjectStatus(o, { id, status: 'active' }))).toBe('CONFLICT');
    for (const x of list) expect(await code(P.toggleProjectCheck(x.client ? c.ctx : o, { projectId: id, key: x.key, done: true }))).toBe('OK');
    expect(await code(P.setProjectStatus(o, { id, status: 'active' }))).toBe('OK');
  });
  it('TIM-07 each budget threshold is announced once and never stops the project', async () => {
    const A = await mkStudio('Bu'), p = await mkProject(A.ctx), o = p.o, m = await addMember(o, 'manager'); await projectMember(o, p.project._id, m.user._id, 'manager'); await (await col('projects')).updateOne({ _id: p.project._id }, { $set: { budgetMinutes: 120, budgetThresholds: [50, 100] } });
    const e = (start: string, end: string) => T.saveEntry(o, { id: null, projectId: String(p.project._id), taskId: null, date: day(-2), start, end, note: 'x', billable: true, reason: '' } as any), n = async () => (col('notifications').then((c) => c.countDocuments({ workspaceId: A.ws._id, type: 'budget', userId: m.user._id })));
    await e('09:00', '09:30'); expect(await n()).toBe(0); await e('10:00', '10:40'); expect(await n()).toBe(1); await e('11:00', '11:10'); expect(await n()).toBe(1); await e('12:00', '13:00'); expect(await n()).toBe(2);
    expect((await (await col('projects')).findOne({ _id: p.project._id }))!.status).toBe('planned');
  });
  it('COM-07 a digest gathers unread items once a day at 8:00 local and leaves out what was lost', async () => {
    const A = await mkStudio('Dg'), r = await mkReview(A.ctx), u = r.client.user, now = new Date(), utc = now.getUTCHours();
    // A fixed-offset zone where it is now 8 in the morning.
    const off = ((8 - utc + 36) % 24) - 12, tz = off === 0 ? 'UTC' : 'Etc/GMT' + (off > 0 ? '-' : '+') + Math.abs(off);
    await (await col('users')).updateOne({ _id: u._id }, { $set: { timezone: tz, prefs: { app: {}, email: {}, digest: 'daily' } } });
    for (const t of ['Một', 'Hai']) await notify(A.ws, [u._id], { type: 'version', title: t, href: '/p/x', audience: 'client', projectId: r.project._id, key: key() } as any);
    const sweep = () => HANDLERS.sweep({ payload: {} } as any), mails = async () => (await col('emailDeliveries')).find({ to: u.email, template: 'digest' }).toArray();
    await sweep(); await sweep(); expect(await mails()).toHaveLength(1);
    await (await col('emailDeliveries')).deleteMany({ to: u.email }); await revokeContact(r.ctx, { id: String(r.client.contact._id) }); await sweep(); expect(await mails()).toHaveLength(0);
  });
  it('BRD-04 hiding our brand follows the plan on portal mail, also after a downgrade', async () => {
    const A = await mkStudio('Wl'); await (await col('workspaces')).updateOne({ _id: A.ws._id }, { $set: { 'branding.hideBranding': true, 'branding.accent': '#0f7048' } });
    const html = async () => render('notify', 'vi', { title: 'x', body: '', url: 'http://localhost/', portal: 'A' }, await brandFor(await wsOf(A.ws._id))).html;
    expect(await html()).not.toContain('Gửi bằng ClientSpace'); await setPlan(A.ws, 'free'); expect(await html()).toContain('Gửi bằng ClientSpace');
  });
  it('REP-07 funnel and REP-08 health count rows that exist, per tenant, for people with the right', async () => {
    const pu = await mkUser('Pl'); await (await col('users')).updateOne({ _id: pu._id }, { $set: { platformRoles: ['support'] } }); const pc = { user: await userOf(pu._id), requestId: 't' };
    const step = async (s: string) => (await Adm.funnel(pc)).steps.find((x) => x.step === s)!.n, was = await step('workspace_created'); const A = await mkStudio('Fn'); await (await col('productEvents')).insertOne({ type: 'workspace_created', workspaceId: A.ws._id, userId: null, at: new Date() } as any); expect(await step('workspace_created')).toBeGreaterThan(was);
    expect(await code(Adm.funnel({ user: A.owner, requestId: 't' }))).toBe('NOT_FOUND'); const ev = JSON.stringify(await (await col('productEvents')).find().toArray()); expect(ev).not.toContain('@'); expect(ev).not.toContain('Poster');
    const B = await mkStudio('Hl'); await (await col('emailDeliveries')).insertMany([{ workspaceId: A.ws._id, to: 'a@t', template: 'notify', status: 'failed', createdAt: new Date() }, { workspaceId: B.ws._id, to: 'b@t', template: 'notify', status: 'failed', createdAt: new Date() }, { workspaceId: B.ws._id, to: 'b@t', template: 'notify', status: 'failed', createdAt: new Date() }].map((x) => ({ ...x, dedupeKey: key() })) as any);
    expect((await R.healthReport(A.ctx)).emails.failed).toBe(1); expect((await R.healthReport(B.ctx)).emails.failed).toBe(2);
  });
  it('SEC-15 failed sign-ins and hammering leave security events without the address or password', async () => {
    const email = 'nan-nhan' + Date.now() + '@test.local'; const last = new Date(); let limited = 0;
    for (let i = 0; i < 12; i++) if ((await code(Auth.passwordLogin({ email, password: 'bi-mat-do-thu-' + i }, '7.7.7.' + i))) === 'RATE_LIMITED') limited++;
    expect(limited).toBeGreaterThan(0); const ev = await (await col('securityEvents')).find({ createdAt: { $gte: last } }).toArray();
    expect(ev.filter((x) => x.type === 'login_failed').length).toBe(10); expect(ev.some((x) => x.type === 'rate_limited')).toBe(true); expect(JSON.stringify(ev)).not.toContain('nan-nhan'); expect(JSON.stringify(ev)).not.toContain('bi-mat');
  });
});

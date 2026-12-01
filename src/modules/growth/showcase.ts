import 'server-only';
import { z } from 'zod';
import { col, eq, isOid, ObjectId, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import { rateLimit } from '@/lib/guard';
import * as V from '@/lib/validate';
import { clientRole, need, type ClientCtx, type MemberCtx } from '@/lib/context';
import type { Workspace } from '@/lib/schema';
import { computeEntitlements, requireFeature } from '@/modules/billing/entitlements';
import { auditCtx, membersWith, notify, stamp } from '@/modules/ops/events';

/**
 * A studio's public page. A piece appears only while four things hold at once: the page is on, the studio picked it, the
 * version is approved, and the client allowed it (or the project has no client). Any one of them going away removes it.
 */
export const showcaseInput = z.object({ enabled: V.bool, headline: V.optStr(120), about: V.optStr(1200), services: V.lines(8, 80), items: V.ids, testimonials: V.ids });
export async function saveShowcase(ctx: MemberCtx, i: z.output<typeof showcaseInput>) {
  need(ctx, 'branding.manage'); requireFeature(ctx, 'branding');
  if (i.enabled && i.headline.length < 3) fail('VALIDATION_ERROR', undefined, { headline: 'Viết một câu giới thiệu ngắn.' });
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, _id: { $in: i.items.map((x) => oid(x)) }, deletedAt: null }, { projection: { _id: 1 } }).toArray();
  const ss = await (await col('surveys')).find({ workspaceId: ctx.ws._id, testimonialConsent: true }).toArray();
  await (await col('workspaces')).updateOne({ _id: ctx.ws._id }, { $set: { showcase: { enabled: i.enabled, headline: i.headline, about: i.about, services: i.services, items: i.items.filter((x) => ds.some((d) => eq(d._id, x))).map((x) => oid(x)) } } });
  await (await col('surveys')).updateMany({ workspaceId: ctx.ws._id }, { $set: { published: false } });
  await (await col('surveys')).updateMany({ workspaceId: ctx.ws._id, testimonialConsent: true, _id: { $in: ss.filter((s) => i.testimonials.includes(String(s._id))).map((s) => s._id) } }, { $set: { published: true } });
  await auditCtx(ctx, 'showcase.saved', ctx.ws.slug, { enabled: i.enabled, items: i.items.length });
}
export async function showcaseCandidates(ctx: MemberCtx) {
  need(ctx, 'branding.manage');
  const ds = await (await col('deliverables')).find({ workspaceId: ctx.ws._id, status: 'approved', kind: { $in: ['image', 'video'] }, deletedAt: null }).sort({ updatedAt: -1 }).limit(100).toArray();
  const ps = await (await col('projects')).find({ _id: { $in: ds.map((d) => d.projectId) } }, { projection: { name: 1, orgId: 1 } }).toArray(), vs = await (await col('assetVersions')).find({ _id: { $in: ds.map((d) => d.approvedVersionId!).filter(Boolean) } }).toArray();
  const surveys = await (await col('surveys')).find({ workspaceId: ctx.ws._id, testimonialConsent: true, testimonialText: { $ne: '' } }).limit(30).toArray();
  return { pieces: ds.map((d) => { const p = ps.find((x) => eq(x._id, d.projectId)); return { id: String(d._id), title: d.title, project: p?.name ?? '', needsConsent: !!p?.orgId, consent: d.showcase ? { by: d.showcase.by, name: d.showcase.showName } : null, assetId: String(vs.find((v) => eq(v._id, d.approvedVersionId))?.assetId ?? '') }; }), testimonials: surveys.map((s) => ({ id: String(s._id), text: s.testimonialText, name: s.name, published: s.published })) };
}
/** The client's own switch. Off means off at the next page view. */
export const consentInput = z.object({ deliverableId: V.id, allow: V.bool, showName: V.bool });
export async function setShowcaseConsent(ctx: ClientCtx, i: z.output<typeof consentInput>) {
  const D = await col('deliverables'), d = (isOid(i.deliverableId) ? await D.findOne({ _id: oid(i.deliverableId), workspaceId: ctx.ws._id, deletedAt: null }) : null) ?? fail('NOT_FOUND');
  if (!clientRole(ctx, d.projectId, 'view')) fail('NOT_FOUND');
  if (!clientRole(ctx, d.projectId, 'approve')) fail('FORBIDDEN', 'Cần người có quyền duyệt phía bạn cho phép.');
  if (d.status !== 'approved') fail('CONFLICT', 'Chỉ áp dụng cho sản phẩm đã duyệt.');
  await D.updateOne({ _id: d._id }, { $set: { showcase: i.allow ? { by: ctx.user.name, userId: ctx.user._id, showName: i.showName, at: new Date() } : null } });
  await auditCtx(ctx, i.allow ? 'showcase.allowed' : 'showcase.withdrawn', i.deliverableId);
}
const open = async (slug: string): Promise<Workspace | null> => {
  const ws = await (await col('workspaces')).findOne({ slug: slug.slice(0, 40), status: 'active', 'showcase.enabled': true });
  return ws && !ws.isDemo && (await computeEntitlements(ws._id)).features.has('branding') ? ws : null;
};
async function pieces(ws: Workspace, only?: string) {
  const ids = ws.showcase!.items, ds = await (await col('deliverables')).find({ workspaceId: ws._id, _id: { $in: only ? ids.filter((x) => eq(x, only)) : ids }, status: 'approved', kind: { $in: ['image', 'video'] }, deletedAt: null }).limit(60).toArray();
  const ps = await (await col('projects')).find({ _id: { $in: ds.map((d) => d.projectId) } }, { projection: { orgId: 1 } }).toArray(), orgs = await (await col('clientOrgs')).find({ _id: { $in: ps.map((p) => p.orgId!).filter(Boolean) } }, { projection: { name: 1 } }).toArray(), vs = await (await col('assetVersions')).find({ _id: { $in: ds.map((d) => d.approvedVersionId!).filter(Boolean) }, status: 'ready' }).toArray();
  return ids.flatMap((id) => {
    const d = ds.find((x) => eq(x._id, id)), p = d && ps.find((x) => eq(x._id, d.projectId)), v = d && vs.find((x) => eq(x._id, d.approvedVersionId));
    if (!d || !p || !v || (p.orgId && !d.showcase)) return [];
    return [{ id: String(d._id), title: d.title, video: d.kind === 'video', client: d.showcase?.showName ? orgs.find((o) => eq(o._id, p.orgId))?.name ?? '' : '', w: v.snapshot.width ?? 1600, h: v.snapshot.height ?? 1200, assetId: v.assetId }];
  });
}
export async function publicShowcase(slug: string) {
  const ws = await open(slug); if (!ws) return null;
  const ent = await computeEntitlements(ws._id), list = await pieces(ws), quotes = await (await col('surveys')).find({ workspaceId: ws._id, published: true, testimonialConsent: true }).sort({ updatedAt: -1 }).limit(9).toArray(), b = ws.branding;
  return { slug: ws.slug, name: b.portalName, accent: b.accent, logoId: b.logoAssetId ? String(b.logoAssetId) : null, hideBranding: b.hideBranding && ent.features.has('white_label'), headline: ws.showcase!.headline, about: ws.showcase!.about, services: ws.showcase!.services, pieces: list.map(({ assetId, ...x }) => { void assetId; return x; }), quotes: quotes.map((q) => ({ text: q.testimonialText, name: q.name, score: q.score })) };
}
/** The image behind one public piece, re-checked on every request. Always a reduced rendition, never the delivered file. */
export async function publicPiece(slug: string, id: string) {
  const ws = await open(slug); if (!ws || !isOid(id)) fail('NOT_FOUND');
  const [p] = await pieces(ws!, id); if (!p) fail('NOT_FOUND');
  return (await (await col('mediaAssets')).findOne({ _id: p.assetId, workspaceId: ws!._id, status: 'ready' })) ?? fail('NOT_FOUND');
}
export const enquiryInput = z.object({ slug: V.str(40), name: V.str(80), email: V.email, company: V.optStr(120), brief: V.str(2000, 10), consent: V.bool.refine((v) => v, 'Cần đồng ý để studio liên hệ lại.'), website: V.optStr(100), started: z.coerce.number().optional() });
/** A visitor's message becomes a lead in the studio's own pipeline. */
export async function enquire(i: z.output<typeof enquiryInput>, ip: string) {
  const ws = (await open(i.slug)) ?? fail('NOT_FOUND');
  await rateLimit('enquiry', ip, 5, 3_600_000); await rateLimit('enquiry_ws', String(ws._id), 60, 86_400_000);
  if (i.website || (i.started && Date.now() - i.started < 2500)) return; // a bot gets the same answer as a person
  const id = new ObjectId();
  await (await col('leads')).insertOne({ _id: id, workspaceId: ws._id, name: i.name, company: i.company, email: i.email, phone: '', stage: 'new', ownerId: null, source: 'Trang giới thiệu', nextAction: 'Phản hồi trong 1 ngày', nextAt: null, brief: i.brief, consentAt: new Date(), convertedOrgId: null, revision: 0, ...stamp() });
  await notify(ws, await membersWith(ws._id, 'lead.manage'), { type: 'request', title: 'Khách mới từ trang giới thiệu: ' + i.name, body: i.brief.slice(0, 120), href: '/w/' + ws.slug + '/clients?tab=leads', audience: 'internal', key: 'enq:' + id });
}

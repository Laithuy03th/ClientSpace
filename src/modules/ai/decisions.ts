import 'server-only';
import { col, oid } from '@/lib/db';
import { fail } from '@/lib/errors';
import { loadProject, need, type MemberCtx, type UserCtx } from '@/lib/context';
import { comparable } from '@/modules/decisions/consensus';
import { decisions } from '@/modules/decisions/records';
import { requirements } from '@/modules/decisions/scope';
import { effective } from '@/modules/decisions/rules';
import { loadDeliverable } from '@/modules/proofing/versions';
import { call, DATA, int, keep, list, obj, str } from './service';

/** Assist only. Sources are what this member may read right now; anything uncited is dropped; every entry point works by hand without it. */
const tokens = (s: string) => new Set(s.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
/** DGR-07. Answers "why" from decisions and agreed requirements of one project, or says there is no record. A client's question only ever meets what that client can open: internal records never reach the prompt. */
export async function why(ctx: UserCtx, i: { projectId: string; q: string }) {
  const p = await loadProject(ctx, i.projectId), ds = (await decisions(ctx, p._id)).slice(0, 60), rs = (await requirements(ctx, p._id)).filter((r) => r.agreedRevision).slice(0, 40), q = tokens(i.q);
  const src = [...ds.map((d) => ({ kind: 'decision' as const, id: String(d._id), label: 'QĐ-' + d.number, text: [d.question, 'Chọn: ' + (d.options.find((o) => o.key === d.selected)?.label ?? d.selected), 'Lý do: ' + d.rationale, 'Người chốt: ' + d.by.name + (d.authority.kind === 'client' ? ' (khách)' : ' (nội bộ)'), d.status === 'superseded' ? 'Đã bị thay' : 'Còn hiệu lực'].join(' | ') })), ...rs.map((r) => ({ kind: 'requirement' as const, id: String(r._id), label: 'YC-' + r.number, text: r.text + ' | ' + r.criteria.join('; ') }))];
  const near = src.map((s) => ({ s, n: [...tokens(s.text)].filter((w) => q.has(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 12).map((x) => x.s);
  if (!near.length) return { answer: 'Chưa có quyết định hay yêu cầu nào ghi về điều này.', sources: [] as { label: string; kind: string; id: string }[], abstained: true };
  const r = await call(ctx, 'why', 'Answer why something was decided, using only the numbered records. Cite record numbers. If the records do not answer it, set found to false. Never infer who agreed to what beyond the records.' + DATA, JSON.stringify({ question: i.q, records: near.map((s, n) => ({ n: n + 1, text: s.text })) }), obj({ found: { type: 'boolean' }, answer: str, cites: list(int) }), (j) => (typeof j.answer === 'string' && Array.isArray(j.cites) ? { found: !!j.found, answer: j.answer.slice(0, 1500), cites: j.cites.filter((n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= near.length) as number[] } : null));
  if (!r.found || !r.cites.length) return { answer: 'Chưa có căn cứ đủ rõ trong các quyết định đã ghi.', sources: [], abstained: true };
  return { answer: r.answer, sources: [...new Set(r.cites)].map((n) => near[n - 1]).map((s) => ({ label: s.label, kind: s.kind, id: s.id })), abstained: false };
}
/** CNS-03. Proposes pairs to look at. Pairs on different versions or places are dropped here, whatever the model says. */
export async function conflicts(ctx: MemberCtx, i: { deliverableId: string }) {
  const { d, p } = await loadDeliverable(ctx, i.deliverableId, 'contribute'), ts = await (await col('threads')).find({ workspaceId: ctx.ws._id, deliverableId: d._id, visibility: 'client', status: 'open', deletedAt: null }).sort({ number: 1 }).limit(60).toArray(), cs = await (await col('comments')).find({ threadId: { $in: ts.map((t) => t._id) }, visibility: 'client', deletedAt: null }).sort({ createdAt: 1 }).toArray();
  if (ts.length < 2) fail('VALIDATION_ERROR', 'Cần ít nhất hai góp ý đang mở.');
  const pairs = await call(ctx, 'conflicts', 'Find pairs of review comments that ask for opposite things about the same spot. Use only thread numbers from the input. Return at most 8 pairs with a short reason.' + DATA, JSON.stringify(ts.map((t) => ({ thread: t.number, version: t.versionNumber, place: t.anchor, text: cs.find((c) => c.threadId.equals(t._id))?.body ?? '' }))).slice(0, 24_000), obj({ pairs: list(obj({ a: int, b: int, reason: str })) }), (j) => (Array.isArray(j.pairs) ? (j.pairs as { a: number; b: number; reason: string }[]).filter((x) => typeof x.reason === 'string') : null));
  const ok = pairs.map((x) => ({ a: ts.find((t) => t.number === x.a), b: ts.find((t) => t.number === x.b), reason: x.reason.slice(0, 200) })).filter((x) => x.a && x.b && x.a !== x.b && comparable({ versionNumber: x.a.versionNumber ?? 0, anchor: x.a.anchor }, { versionNumber: x.b.versionNumber ?? 0, anchor: x.b.anchor })).slice(0, 8);
  await keep(ctx, 'conflicts', d._id, p._id, { pairs: ok.map((x) => [x.a!.number, x.b!.number]) }, ok.flatMap((x) => [String(x.a!._id), String(x.b!._id)]));
  return { pairs: ok.map((x) => ({ a: x.a!.number, b: x.b!.number, aId: String(x.a!._id), bId: String(x.b!._id), reason: x.reason })), dropped: pairs.length - ok.length };
}
/** MEM-08. Off unless the workspace switched it on for this client. Reads confirmed rules only, never conversations. */
export async function ruleHints(ctx: MemberCtx, i: { projectId: string; text: string }) {
  need(ctx, 'client.manage'); const p = await loadProject(ctx, i.projectId); if (!p.orgId) fail('VALIDATION_ERROR'); const o = await (await col('clientOrgs')).findOne({ _id: p.orgId!, workspaceId: ctx.ws._id }); if (!o?.aiMemory) fail('FEATURE_UNAVAILABLE', 'Bộ nhớ AI cho khách này đang tắt.');
  const rs = (await effective(ctx, p.orgId!, p._id)).applied.filter((r) => r.scope !== 'contact'); if (!rs.length) return { hits: [] as { ruleId: string; version: number; text: string; note: string }[] };
  const hits = await call(ctx, 'rule_hints', 'List which numbered brand rules may be affected by the described work, with a short note. If none apply return an empty list. Do not judge compliance.' + DATA, JSON.stringify({ work: i.text.slice(0, 2000), rules: rs.map((r, n) => ({ n: n + 1, text: r.text })) }), obj({ hits: list(obj({ n: int, note: str })) }), (j) => (Array.isArray(j.hits) ? (j.hits as { n: number; note: string }[]).filter((h) => Number.isInteger(h.n) && h.n >= 1 && h.n <= rs.length) : null));
  return { hits: hits.map((h) => ({ ruleId: String(rs[h.n - 1]._id), version: rs[h.n - 1].version, text: rs[h.n - 1].text, note: String(h.note).slice(0, 200) })) };
}
export async function setAiMemory(ctx: MemberCtx, i: { orgId: string; on: boolean }) { need(ctx, 'client.manage'); const r = await (await col('clientOrgs')).updateOne({ _id: oid(i.orgId), workspaceId: ctx.ws._id }, { $set: { aiMemory: i.on } }); if (!r.matchedCount) fail('NOT_FOUND'); }

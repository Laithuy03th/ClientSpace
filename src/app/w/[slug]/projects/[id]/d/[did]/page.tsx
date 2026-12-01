import type { Metadata } from 'next';
import { one, pageMember, safe, type SP } from '@/lib/page';
import { roomData } from '@/modules/proofing/review';
import { ReviewRoom } from '@/components/review/room';
import { RoomTools, VersionTools } from '@/components/review/studio-tools';
import { col, oid } from '@/lib/db';
import { capabilities } from '@/lib/env';
import { transcriptHost } from '@/modules/ai/transcribe';

export const metadata: Metadata = { title: 'Phòng duyệt' };
export default async function StudioRoom({ params, searchParams }: { params: Promise<{ slug: string; id: string; did: string }>; searchParams: SP }) {
  const { slug, did } = await params, ctx = await pageMember(slug), sp = await searchParams;
  const room = await safe(() => roomData(ctx, did, Number(one(sp.v)) || null));
  const access = await (await col('clientAccess')).find({ workspaceId: ctx.ws._id, projectId: oid(room.project.id), roles: 'approve' }).toArray();
  const contacts = await (await col('clientContacts')).find({ workspaceId: ctx.ws._id, _id: { $in: access.map((a) => a.contactId) }, status: 'active' }).toArray();
  const links = room.right === 'manage' ? await (await col('guestLinks')).find({ workspaceId: ctx.ws._id, deliverableId: oid(did), revokedAt: null, expiresAt: { $gt: new Date() } }).toArray() : [];
  const openPrev = room.threads.filter((t) => t.status === 'open' || t.status === 'resolved').map((t) => ({ id: t.id, number: t.number, text: t.comments[0]?.body.slice(0, 80) ?? '', status: t.status, visibility: t.visibility }));
  const toolProps = { slug, room, approvers: contacts.map((c) => ({ value: String(c._id), label: c.name })), multi: ctx.ent.features.has('multi_approver'), guest: ctx.ent.features.has('guest_links'), email: capabilities().email, transcribe: capabilities().transcribe && ctx.ent.features.has('ai') ? transcriptHost() : '', media: capabilities().media && !ctx.ws.isDemo && ctx.ws.status === 'active', links: links.map((l) => ({ id: String(l._id), label: l.label, expiresAt: l.expiresAt.toISOString(), uses: l.uses })), threads: openPrev, ai: ctx.ent.features.has('ai') && capabilities().ai, linkDays: ctx.ws.policies.linkTtlDays, demo: !!ctx.ws.isDemo };
  return <ReviewRoom key={room.version?.id ?? 'none'} initial={room} who={'w:' + slug} back={{ href: '/w/' + slug + '/projects/' + room.project.id, label: room.project.name }} evidenceHref={'/w/' + slug + '/evidence/' + did} canCompare={ctx.ent.features.has('compare')} taskBase={'/w/' + slug + '/projects/' + room.project.id + '/tasks?t='} tools={<RoomTools {...toolProps} />} versionExtra={<VersionTools {...toolProps} />} />;
}

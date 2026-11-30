import { Users } from 'lucide-react';
import { pageMember, safe } from '@/lib/page';
import { has, loadProject } from '@/lib/context';
import { col, eq } from '@/lib/db';
import { activeMembers } from '@/modules/workspaces/service';
import { Avatar, Badge, Card, CardHead, Empty, LinkButton, Status } from '@/components/ui/display';
import { ActionButton, ActionForm, Check, Select, Submit } from '@/components/ui/form';
import { DialogButton } from '@/components/ui/overlay';
import { InviteBox } from '@/components/invite-box';
import { accessAction, inviteContactAction, projectMemberAction } from '@/app/w/actions';
import { ROLE_LABEL } from '@/lib/permissions';

const PR = { manager: 'Phụ trách', contributor: 'Làm việc', viewer: 'Chỉ xem' } as const;
export default async function People({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params, ctx = await pageMember(slug), p = await safe(() => loadProject(ctx, id)), manage = p.right === 'manage' && ctx.ws.status === 'active', w = { workspaceId: ctx.ws._id };
  const [members, pm, contacts, access, inv] = [await activeMembers(ctx), await (await col('projectMembers')).find({ ...w, projectId: p._id }).toArray(), p.orgId ? await (await col('clientContacts')).find({ ...w, orgId: p.orgId, status: { $ne: 'revoked' } }).toArray() : [], await (await col('clientAccess')).find({ ...w, projectId: p._id }).toArray(), await (await col('invitations')).find({ ...w, kind: 'client', status: 'pending', projectIds: p._id, expiresAt: { $gt: new Date() } }).toArray()];
  const inTeam = pm.map((x) => ({ x, m: members.find((m) => m.id === String(x.userId)) })).filter((x) => x.m);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card><CardHead title="Nhóm thực hiện" sub="Chủ sở hữu và quản trị luôn vào được dự án." action={manage && <DialogButton label="Thêm người" size="sm" variant="soft" title="Thêm vào dự án"><ActionForm action={projectMemberAction.bind(null, slug)} className="space-y-4"><input type="hidden" name="projectId" value={id} /><Select label="Thành viên" name="userId" options={members.filter((m) => !pm.some((x) => String(x.userId) === m.id)).map((m) => ({ value: m.id, label: m.name + ' · ' + ROLE_LABEL[m.role] }))} /><Select label="Quyền trong dự án" name="role" defaultValue="contributor" options={Object.entries(PR).map(([value, label]) => ({ value, label }))} /><Submit>Thêm</Submit></ActionForm></DialogButton>} />
        <ul className="divide-y divide-line">{inTeam.map(({ x, m }) => <li key={m!.id} className="flex flex-wrap items-center gap-3 px-5 py-3"><Avatar name={m!.name} size={34} /><span className="flex-1"><span className="block font-medium">{m!.name}</span><span className="text-sm text-muted">{PR[x.role]}{eq(p.managerId, x.userId) ? ' chính' : ''}</span></span>{manage && !eq(p.managerId, x.userId) && <><ActionButton action={projectMemberAction.bind(null, slug)} data={{ projectId: id, userId: m!.id, role: x.role === 'viewer' ? 'contributor' : 'viewer' }} variant="ghost">{x.role === 'viewer' ? 'Cho làm việc' : 'Chỉ cho xem'}</ActionButton><ActionButton action={projectMemberAction.bind(null, slug)} data={{ projectId: id, userId: m!.id, role: 'remove' }} variant="ghost" confirm={'Gỡ ' + m!.name + ' khỏi dự án?'}>Gỡ</ActionButton></>}</li>)}</ul></Card>
      <Card><CardHead title="Phía khách hàng" sub="Mỗi người chỉ thấy dự án được chia sẻ." />
        {!p.orgId ? <p className="px-5 py-6 text-muted">Đây là dự án nội bộ. Gắn khách hàng trong Cài đặt để mời họ.</p> : contacts.length ? <ul className="divide-y divide-line">{contacts.map((c) => { const a = access.find((x) => eq(x.contactId, c._id)), waiting = inv.some((i) => eq(i.contactId, c._id)); return (
          <li key={String(c._id)} className="flex flex-wrap items-center gap-3 px-5 py-3"><Avatar name={c.name} size={34} /><span className="min-w-0 flex-1 basis-44"><span className="block font-medium">{c.name}</span><span className="block truncate text-sm text-muted">{c.email}</span></span>
            <span className="flex flex-wrap gap-1.5">{a ? <>{a.roles.includes('approve') && <Badge tone="ok">Duyệt</Badge>}{a.roles.includes('comment') && <Badge>Góp ý</Badge>}{!a.roles.includes('comment') && <Badge>Chỉ xem</Badge>}</> : waiting ? <Status s="invited" /> : <Badge>Chưa chia sẻ</Badge>}{c.billing && <Badge tone="info">Thanh toán</Badge>}</span>
            {manage && (c.status === 'active' ? <DialogButton label={a ? 'Đổi quyền' : 'Chia sẻ'} size="sm" variant={a ? 'ghost' : 'soft'} title={c.name}><ActionForm action={accessAction.bind(null, slug)} className="space-y-3"><input type="hidden" name="contactId" value={String(c._id)} /><input type="hidden" name="projectId" value={id} /><Roles on={a?.roles ?? ['comment']} /><div className="flex gap-2"><Submit>Lưu quyền</Submit>{a && <Submit variant="danger" name="remove" value="true">Gỡ khỏi dự án</Submit>}</div></ActionForm></DialogButton> : has(ctx, 'client.manage') && <InviteBox action={inviteContactAction.bind(null, slug)} label={waiting ? 'Mời lại' : 'Mời'} size="sm" title={'Mời ' + c.name} sub={c.email}><input type="hidden" name="contactId" value={String(c._id)} /><input type="hidden" name="projectIds[]" value={id} /><Roles on={['comment', 'approve']} /></InviteBox>)}</li>); })}</ul> : <Empty icon={<Users size={20} />} title="Khách hàng chưa có liên hệ nào" action={<LinkButton size="sm" variant="soft" href={'/w/' + slug + '/clients/' + p.orgId}>Thêm liên hệ</LinkButton>} />}</Card>
    </div>
  );
}
function Roles({ on }: { on: string[] }) { return <fieldset><legend className="mb-1 font-medium">Được làm gì</legend><p className="text-sm text-muted">Xem bản đã gửi là mặc định.</p><Check name="roles[]" value="comment" label="Góp ý" defaultChecked={on.includes('comment')} /><Check name="roles[]" value="approve" label="Duyệt" hint="Quyền duyệt không kèm quyền tài chính." defaultChecked={on.includes('approve')} /></fieldset>; }

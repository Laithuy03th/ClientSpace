import { pageAuth } from '@/lib/page';
import { myPlaces } from '@/modules/workspaces/service';
import { Card } from '@/components/ui/display';
import { ActionForm, Input, Select, Submit } from '@/components/ui/form';
import { AvatarPick } from '@/components/account-ui';
import { changeEmailAction, profileAction } from '@/modules/auth/actions';
import { TIMEZONES } from '@/lib/time';
import { capabilities } from '@/lib/env';
export const metadata = { title: 'Hồ sơ' };
export default async function Profile() {
  const { user: u } = await pageAuth(), p = await myPlaces(u._id), st = p.studios.find((s) => !s.ws.isDemo), po = p.portals.find((x) => !x.isDemo), tz = TIMEZONES.includes(u.timezone) ? TIMEZONES : [u.timezone, ...TIMEZONES];
  return <div className="space-y-6"><Card className="p-6"><ActionForm action={profileAction} className="space-y-5"><AvatarPick slug={capabilities().media ? st?.ws.slug ?? po?.slug ?? null : null} door={st ? 'w' : 'p'} name={u.name} current={u.avatarAssetId ? '/api/media/public/' + u.avatarAssetId : null}><span className="text-sm text-muted">Tham gia một không gian để đổi ảnh.</span></AvatarPick><Input label="Tên" name="name" defaultValue={u.name} /><div className="grid gap-4 sm:grid-cols-3"><Select label="Ngôn ngữ" name="locale" defaultValue={u.locale} options={[{ value: 'vi', label: 'Tiếng Việt' }, { value: 'en', label: 'English' }]} /><Select label="Múi giờ" name="timezone" defaultValue={u.timezone} options={tz.map((z) => ({ value: z, label: z.replace('_', ' ') }))} /><Select label="Giao diện" name="theme" defaultValue={u.theme} options={[{ value: 'system', label: 'Theo hệ thống' }, { value: 'light', label: 'Sáng' }, { value: 'dark', label: 'Tối' }]} /></div><Submit>Lưu hồ sơ</Submit></ActionForm></Card><Card className="p-6"><h2 className="mb-1 text-xl">Email</h2><p className="mb-4">{u.email} <span className="text-muted">{u.emailVerifiedAt ? '(đã xác minh)' : '(chưa xác minh)'}</span></p>{capabilities().email && !u.isDemo ? <ActionForm action={changeEmailAction} reset className="flex flex-wrap items-end gap-3"><Input label="Đổi sang email mới" name="email" type="email" wrap="flex-1" /><Submit variant="soft">Gửi thư xác nhận</Submit></ActionForm> : <p className="text-sm text-muted">Đổi email cần gửi thư xác nhận, hiện chưa dùng được ở đây.</p>}</Card></div>;
}

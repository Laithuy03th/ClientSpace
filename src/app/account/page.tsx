import { getT } from '@/lib/locale';
import { pageAuth } from '@/lib/page';
import { myPlaces } from '@/modules/workspaces/service';
import { Card } from '@/components/ui/display';
import { ActionForm, Input, Select, Submit } from '@/components/ui/form';
import { AvatarPick } from '@/components/account-ui';
import { changeEmailAction, profileAction } from '@/modules/auth/actions';
import { TIMEZONES } from '@/lib/time';
import { capabilities } from '@/lib/env';
export const metadata = { title: 'Hồ sơ' };
export default async function Profile() { const tr = await getT();
  const { user: u } = await pageAuth(), p = await myPlaces(u._id), st = p.studios.find((s) => !s.ws.isDemo), po = p.portals.find((x) => !x.isDemo), tz = TIMEZONES.includes(u.timezone) ? TIMEZONES : [u.timezone, ...TIMEZONES];
  return <div className="space-y-6"><Card className="p-6"><ActionForm action={profileAction} className="space-y-5"><AvatarPick slug={capabilities().media ? st?.ws.slug ?? po?.slug ?? null : null} door={st ? 'w' : 'p'} name={u.name} current={u.avatarAssetId ? '/api/media/public/' + u.avatarAssetId : null}><span className="text-sm text-muted">{tr('Tham gia một không gian để đổi ảnh.')}</span></AvatarPick><Input label={tr('Tên')} name="name" defaultValue={u.name} /><div className="grid gap-4 sm:grid-cols-3"><Select label={tr('Ngôn ngữ')} name="locale" defaultValue={u.locale} options={[{ value: 'vi', label: tr('Tiếng Việt') }, { value: 'en', label: 'English' }]} /><Select label={tr('Múi giờ')} name="timezone" defaultValue={u.timezone} options={tz.map((z) => ({ value: z, label: z.replace('_', ' ') }))} /><Select label={tr('Giao diện')} name="theme" defaultValue={u.theme} options={[{ value: 'system', label: tr('Theo hệ thống') }, { value: 'light', label: tr('Sáng') }, { value: 'dark', label: tr('Tối') }]} /></div><Submit>{tr('Lưu hồ sơ')}</Submit></ActionForm></Card><Card className="p-6"><h2 className="mb-1 text-xl">Email</h2><p className="mb-4">{u.email} <span className="text-muted">{u.emailVerifiedAt ? tr('(đã xác minh)') : tr('(chưa xác minh)')}</span></p>{capabilities().email && !u.isDemo ? <ActionForm action={changeEmailAction} reset className="flex flex-wrap items-end gap-3"><Input label={tr('Đổi sang email mới')} name="email" type="email" wrap="flex-1" /><Submit variant="soft">{tr('Gửi thư xác nhận')}</Submit></ActionForm> : <p className="text-sm text-muted">{tr('Đổi email cần gửi thư xác nhận, hiện chưa dùng được ở đây.')}</p>}</Card></div>;
}

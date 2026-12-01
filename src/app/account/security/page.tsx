import type { T } from '@/lib/i18n';
import { getT } from '@/lib/locale';
import { pageAuth, one, type SP } from '@/lib/page';
import { col } from '@/lib/db';
import { capabilities } from '@/lib/env';
import { Badge, Card, CardHead, Notice } from '@/components/ui/display';
import { ActionButton, ActionForm, Input, Submit } from '@/components/ui/form';
import { MfaPanel, softBtn } from '@/components/account-ui';
import { mfaDisableAction, revokeOthersAction, revokeSessionAction, setPasswordAction, unlinkAction } from '@/modules/auth/actions';
import { fmtDateTime, relative } from '@/lib/time';
export const metadata = { title: 'Bảo mật' };
const agent = (s: string, t: T) => (/Edg\//.test(s) ? 'Edge' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : t('Trình duyệt')) + (/Windows/.test(s) ? t(' trên ') + 'Windows' : /Android/.test(s) ? t(' trên ') + 'Android' : /iPhone|iPad/.test(s) ? t(' trên ') + 'iOS' : /Mac OS/.test(s) ? t(' trên ') + 'macOS' : '');
export default async function Security({ searchParams }: { searchParams: SP }) { const tr = await getT();
  const a = await pageAuth(), u = a.user, c = capabilities(), ss = await (await col('sessions')).find({ userId: u._id, expiresAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).limit(30).toArray(), acc = await (await col('authAccounts')).find({ userId: u._id }).toArray(), left = u.mfa?.enabledAt ? await (await col('recoveryCodes')).countDocuments({ userId: u._id, usedAt: null }) : 0;
  return (
    <div className="space-y-6">{one((await searchParams).linked) && <Notice tone="ok">{tr('Đã liên kết cách đăng nhập mới.')}</Notice>}
      <Card className="p-6"><h2 className="mb-1 text-xl">{tr('Xác thực hai bước')}</h2>{u.mfa?.enabledAt || (c.encryption && !u.isDemo) ? <><p className="mb-4 text-muted">{tr('Thêm một lớp bảo vệ bằng ứng dụng xác thực.')}</p><MfaPanel enabled={!!u.mfa?.enabledAt} left={left} disable={<ActionButton action={mfaDisableAction} variant="danger" confirm={tr('Tắt xác thực hai bước?')}>{tr('Tắt')}</ActionButton>} /></> : <p className="text-muted">{tr('Chưa dùng được trên hệ thống này.')}</p>}</Card>
      {c.password && !u.isDemo && <Card className="p-6"><h2 className="mb-3 text-xl">{u.passwordHash ? tr('Đổi mật khẩu') : tr('Đặt mật khẩu')}</h2><ActionForm action={setPasswordAction} reset className="flex flex-wrap items-end gap-3"><Input label={tr('Mật khẩu mới')} name="password" type="password" autoComplete="new-password" hint={tr('Ít nhất 10 ký tự. Các phiên khác sẽ đăng xuất.')} wrap="flex-1" /><Submit variant="soft">{tr('Lưu')}</Submit></ActionForm></Card>}
      <Card className="p-6"><h2 className="mb-3 text-xl">{tr('Cách đăng nhập')}</h2><ul className="mb-4 space-y-2">{acc.map((x) => <li key={String(x._id)} className="flex items-center justify-between"><span>{x.provider === 'google' ? 'Google' : c.oidcLabel} · {x.email}</span><ActionButton action={unlinkAction} data={{ id: String(x._id) }} variant="ghost" confirm={tr('Gỡ cách đăng nhập này?')}>{tr('Gỡ')}</ActionButton></li>)}{u.passwordHash && <li>{tr('Email và mật khẩu')}</li>}{!acc.length && !u.passwordHash && <li className="text-muted">{tr('Chưa có.')}</li>}</ul><div className="flex flex-wrap gap-2">{c.google && !acc.some((x) => x.provider === 'google') && <a className={softBtn} href="/api/auth/google/start?mode=link">{tr('Liên kết Google')}</a>}{c.oidc && !acc.some((x) => x.provider === 'oidc') && <a className={softBtn} href="/api/auth/oidc/start?mode=link">{tr('Liên kết')}{' '}{c.oidcLabel}</a>}</div></Card>
      <Card><CardHead title={tr('Phiên đăng nhập')} action={ss.length > 1 && <ActionButton action={revokeOthersAction} variant="danger" confirm={tr('Đăng xuất mọi thiết bị khác?')}>{tr('Đăng xuất nơi khác')}</ActionButton>} /><ul className="divide-y divide-line">{ss.map((s) => <li key={s.pid} className="flex flex-wrap items-center gap-3 px-5 py-3"><span className="flex-1"><b>{agent(s.ua, tr)}</b>{s._id === a.session._id && <Badge tone="ok" className="ml-2">{tr('Phiên này')}</Badge>}<span className="block text-sm text-muted">{tr('Hoạt động')}{' '}{relative(s.lastSeenAt, u.locale)}{' '}{tr('· đăng nhập')}{' '}{fmtDateTime(s.createdAt, u.timezone)}</span></span>{s._id !== a.session._id && <ActionButton action={revokeSessionAction} data={{ pid: s.pid }}>{tr('Đăng xuất')}</ActionButton>}</li>)}</ul></Card>
    </div>
  );
}

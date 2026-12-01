'use client';
import { useT } from './i18n-client';
import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { TabLinks, Notice, btn, Avatar } from './ui/display';
import { ActionButton, ActionForm, CopyButton, Input, Submit } from './ui/form';
import { Uploader } from './upload';
import { mfaEnableAction, mfaStartAction, recoveryAction } from '@/modules/auth/actions';
export function AccountTabs() { const tr = useT(); const p = usePathname(); return <TabLinks label={tr('Tài khoản')} current={p.split('/')[2] ?? ''} items={[{ key: '', label: tr('Hồ sơ'), href: '/account' }, { key: 'security', label: tr('Bảo mật'), href: '/account/security' }, { key: 'notifications', label: tr('Thông báo'), href: '/account/notifications' }, { key: 'data', label: tr('Dữ liệu'), href: '/account/data' }]} />; }
function Codes({ codes }: { codes: string[] }) { const tr = useT(); return <div className="space-y-3"><Notice tone="warn" title={tr('Lưu các mã này ngay')}>{tr('Mỗi mã dùng một lần khi mất thiết bị. Trang này không hiện lại chúng.')}</Notice><pre className="num grid grid-cols-2 gap-2 rounded-lg bg-sunken p-4">{codes.map((c) => <span key={c}>{c}</span>)}</pre><CopyButton text={codes.join('\n')}>{tr('Sao chép tất cả')}</CopyButton></div>; }
/** One component for both states, so the codes shown after enabling survive the page refresh that follows. */
export function MfaPanel({ enabled, left, disable }: { enabled: boolean; left: number; disable: React.ReactNode }) { const tr = useT();
  const [s, set] = useState<{ secret: string; qr: string } | null>(null), [codes, setCodes] = useState<string[] | null>(null);
  if (codes) return <Codes codes={codes} />;
  if (enabled) return <div className="space-y-4"><p>{tr('Đang bật, còn')}{' '}{left}{' '}{tr('mã khôi phục.')}</p><div className="flex flex-wrap gap-2"><ActionButton action={recoveryAction} onOk={(d) => setCodes(d.codes)}>{tr('Tạo bộ mã khôi phục mới')}</ActionButton>{disable}</div><p className="text-sm text-muted">{tr('Mất thiết bị: đăng nhập bằng một mã khôi phục, rồi tắt và thiết lập lại. Hết mã: liên hệ hỗ trợ để xác minh danh tính.')}</p></div>;
  if (!s) return <ActionButton action={mfaStartAction} variant="primary" size="md" onOk={set}>{tr('Bật xác thực hai bước')}</ActionButton>;
  return <div className="space-y-4"><p>{tr('Quét mã bằng ứng dụng xác thực, rồi nhập mã 6 số.')}</p><img src={s.qr} alt={tr('Mã QR thiết lập')} width={220} height={220} className="rounded-lg bg-white p-2" /><p className="text-sm">{tr('Không quét được? Nhập khoá:')}{' '}<span className="num break-all">{s.secret}</span></p><ActionForm action={mfaEnableAction} closeDialog={false} className="flex flex-wrap items-end gap-3" onOk={(d) => setCodes(d.codes)}><Input label={tr('Mã 6 số')} name="code" inputMode="numeric" autoComplete="one-time-code" /><Submit>{tr('Xác nhận')}</Submit></ActionForm></div>;
}
export function AvatarPick({ slug, door, name, current, children }: { slug: string | null; door: 'w' | 'p'; name: string; current: string | null; children: React.ReactNode }) { const tr = useT();
  const [id, set] = useState(''), router = useRouter();
  return <div className="flex flex-wrap items-center gap-4"><Avatar name={name} size={64} src={id ? '/api/media/public/' + id : current} /><input type="hidden" name="avatarAssetId" value={id} /><div className="min-w-0 flex-1">{slug ? <Uploader compact target={{ door, slug, purpose: 'avatar' }} accept="image/*" label={tr('Ảnh đại diện')} hint={tr('Tối đa 2 MB. Ảnh này công khai với người cùng làm việc.')} onDone={(u) => { set(u.assetId); router.refresh(); }} /> : children}</div></div>;
}
export const softBtn = btn('soft', 'md');

'use client';
import { useT } from './i18n-client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { ReauthProvider } from './ui/overlay';
import { ActionForm, Input, Submit } from './ui/form';
import { btn } from './ui/display';
import { reauthAction } from '@/modules/auth/actions';

export function Reauth({ children, demo, password, mfa, providers, oidcLabel }: { children: ReactNode; demo: boolean; password: boolean; mfa: boolean; providers: string[]; oidcLabel: string }) { const tr = useT();
  const path = usePathname();
  return (
    <ReauthProvider form={(done) => (
      <div className="space-y-4">
        {demo ? <ActionForm action={reauthAction} closeDialog={false} onOk={done}><Submit className="w-full">{tr('Tiếp tục trong bản demo')}</Submit></ActionForm> : <>
          {(password || mfa) && <ActionForm action={reauthAction} closeDialog={false} onOk={done} className="space-y-4">{password && <Input label={tr('Mật khẩu')} name="password" type="password" autoComplete="current-password" />}{mfa && <Input label={password ? tr('hoặc mã xác thực') : tr('Mã xác thực')} name="code" inputMode="numeric" autoComplete="one-time-code" />}<Submit className="w-full">{tr('Xác minh')}</Submit></ActionForm>}
          {providers.map((p) => <a key={p} className={btn('soft', 'md', 'w-full')} href={'/api/auth/' + p + '/start?mode=reauth&next=' + encodeURIComponent(path)}>{tr('Xác minh bằng')}{' '}{p === 'google' ? 'Google' : oidcLabel}</a>)}
          {!password && !mfa && !providers.length && <p>{tr('Tài khoản này chưa có cách xác minh lại. Hãy đặt mật khẩu qua “Quên mật khẩu”.')}</p>}
        </>}
      </div>
    )}>{children}</ReauthProvider>
  );
}

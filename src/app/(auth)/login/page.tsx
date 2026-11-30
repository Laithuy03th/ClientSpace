import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { Or, ProviderButtons } from '@/components/auth-buttons';
import { ActionForm, Input, Submit } from '@/components/ui/form';
import { Notice } from '@/components/ui/display';
import { capabilities } from '@/lib/env';
import { getAuth } from '@/lib/session';
import { one, type SP } from '@/lib/page';
import { safeNext } from '@/modules/auth/service';
import { loginAction, magicRequestAction } from '@/modules/auth/actions';

export const metadata = { title: 'Đăng nhập' };
export default async function Login({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams, next = safeNext(one(sp.next)) || '/app', c = capabilities();
  if (await getAuth()) redirect(next);
  return (
    <AuthShell title="Đăng nhập" sub="Dùng đúng email đã nhận lời mời nếu bạn là khách của một studio." foot={<>Chưa có tài khoản? <Link className="font-semibold text-ink underline underline-offset-4" href={'/signup?next=' + encodeURIComponent(next)}>Tạo tài khoản</Link></>}>
      {one(sp.error) && <div className="mb-4"><Notice tone="bad">{one(sp.error).slice(0, 300)}</Notice></div>}
      {one(sp.next).startsWith('/invite') && <div className="mb-4"><Notice>Đăng nhập để nhận lời mời.</Notice></div>}
      <ProviderButtons google={c.google} oidc={c.oidc} oidcLabel={c.oidcLabel} next={next} />
      {(c.google || c.oidc) && c.password && <Or />}
      {c.password && <>
        <ActionForm action={loginAction} className="space-y-4"><input type="hidden" name="next" value={next} /><Input label="Email" name="email" type="email" autoComplete="username" required /><Input label="Mật khẩu" name="password" type="password" autoComplete="current-password" required /><Submit size="lg" className="w-full">Đăng nhập</Submit></ActionForm>
        <p className="mt-3 text-sm"><Link className="underline underline-offset-4" href="/forgot-password">Quên mật khẩu?</Link></p>
        {c.email && <details className="mt-5 rounded-lg border border-line p-4"><summary className="cursor-pointer font-medium">Gửi link đăng nhập qua email</summary><ActionForm action={magicRequestAction} className="mt-3 space-y-3"><input type="hidden" name="next" value={next} /><Input label="Email" name="email" type="email" autoComplete="username" /><Submit variant="soft" className="w-full">Gửi link</Submit></ActionForm></details>}
      </>}
      {!c.google && !c.oidc && !c.password && <Notice tone="warn" title="Chưa có cách đăng nhập nào được bật">Quản trị viên cần cấu hình Google, OIDC hoặc email/mật khẩu trong biến môi trường.</Notice>}
    </AuthShell>
  );
}

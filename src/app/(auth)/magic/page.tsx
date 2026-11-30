import { AuthShell } from '@/components/auth-shell';
import { ActionForm, Submit } from '@/components/ui/form';
import { one, type SP } from '@/lib/page';
import { magicUseAction } from '@/modules/auth/actions';
export const metadata = { title: 'Đăng nhập bằng link', referrer: 'no-referrer' as const };
export default async function Magic({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return <AuthShell title="Đăng nhập bằng link" sub="Link dùng một lần."><ActionForm action={magicUseAction}><input type="hidden" name="token" value={one(sp.token)} /><input type="hidden" name="next" value={one(sp.next)} /><Submit size="lg" className="w-full">Đăng nhập</Submit></ActionForm></AuthShell>;
}

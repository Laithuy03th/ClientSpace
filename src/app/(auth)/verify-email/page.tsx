import { AuthShell } from '@/components/auth-shell';
import { ActionForm, Submit } from '@/components/ui/form';
import { one, type SP } from '@/lib/page';
import { verifyEmailAction } from '@/modules/auth/actions';
export const metadata = { title: 'Xác minh email', referrer: 'no-referrer' as const };
/** A button, not an automatic GET: mail scanners that prefetch links must not burn the one-time token. */
export default async function Verify({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return <AuthShell title={one(sp.change) ? 'Xác nhận email mới' : 'Xác minh email'} sub="Bấm nút để hoàn tất."><ActionForm action={verifyEmailAction}><input type="hidden" name="token" value={one(sp.token)} /><input type="hidden" name="next" value={one(sp.next)} /><input type="hidden" name="change" value={one(sp.change)} /><Submit size="lg" className="w-full">Xác minh</Submit></ActionForm></AuthShell>;
}

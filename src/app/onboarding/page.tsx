import { getT } from '@/lib/locale';
import { redirect } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { pageAuth } from '@/lib/page';
import { INDUSTRIES } from '@/modules/workspaces/service';
import { CURRENCIES } from '@/lib/money';
import { TIMEZONES } from '@/lib/time';
import { CreateWorkspaceForm } from '@/components/onboarding-form';
import { Notice } from '@/components/ui/display';

export const metadata = { title: 'Tạo studio' };
export default async function Onboarding() { const tr = await getT();
  const a = await pageAuth();
  if (a.user.isDemo) redirect('/app');
  return <AuthShell title={tr('Tạo studio của bạn')} sub={tr('Mất một phút. Mọi thứ đều đổi được sau, trừ đơn vị tiền tệ.')}>{!a.user.emailVerifiedAt && <div className="mb-4"><Notice tone="warn">{tr('Email của bạn chưa được xác minh. Bạn vẫn tạo studio được, nhưng chưa nhận được lời mời từ nơi khác.')}</Notice></div>}<CreateWorkspaceForm industries={Object.entries(INDUSTRIES).map(([value, label]) => ({ value, label: tr(label) }))} currencies={Object.keys(CURRENCIES).map((c) => ({ value: c, label: c }))} timezones={TIMEZONES.map((z) => ({ value: z, label: z.replace('_', ' ') }))} /></AuthShell>;
}

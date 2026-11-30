import { Lock } from 'lucide-react';
import { Empty, LinkButton } from '@/components/ui/display';
import { one, type SP } from '@/lib/page';
export const metadata = { title: 'Không có quyền' };
export default async function Denied({ searchParams }: { searchParams: SP }) {
  return <main id="main" className="grid min-h-dvh place-items-center p-6"><Empty page icon={<Lock size={20} />} title="Bạn không có quyền xem trang này" body={one((await searchParams).m).slice(0, 200)} action={<LinkButton href="/app">Về trang của tôi</LinkButton>} /></main>;
}

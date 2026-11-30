import { pageGuest, safe, one, type SP } from '@/lib/page';
import { roomData } from '@/modules/proofing/review';
import { ReviewRoom } from '@/components/review/room';
export const metadata = { title: 'Xem và góp ý', robots: { index: false } };
export default async function Guest({ searchParams }: { searchParams: SP }) {
  const ctx = await pageGuest(), room = await safe(async () => roomData(ctx, String(ctx.link.deliverableId), Number(one((await searchParams).v)) || null));
  return <ReviewRoom key={room.version?.id ?? 'none'} initial={room} who="g:" back={{ href: '/', label: 'ClientSpace' }} canCompare={false} />;
}

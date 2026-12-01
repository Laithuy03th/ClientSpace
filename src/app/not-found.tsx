import { Leaves } from '@/components/fx/fx';
import { Empty, LinkButton, Logo } from '@/components/ui/display';
export default function NotFound() {
  return <main id="main" className="relative grid min-h-dvh place-items-center overflow-hidden p-6"><div className="aurora opacity-70"><i /></div><Leaves tone="light" n={22} fireflies={14} /><div className="relative"><div className="flex justify-center"><Logo size={28} /></div><Empty page title="Không tìm thấy trang này" body="Link có thể đã cũ, hoặc bạn không có quyền xem. Nếu được mời, hãy đăng nhập đúng email nhận lời mời." action={<><LinkButton href="/app">Về trang của tôi</LinkButton><LinkButton href="/" variant="soft">Trang chủ</LinkButton></>} /></div></main>;
}

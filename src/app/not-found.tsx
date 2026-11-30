import { Empty, LinkButton, Logo } from '@/components/ui/display';
export default function NotFound() {
  return <main id="main" className="grid min-h-dvh place-items-center p-6"><div><div className="flex justify-center"><Logo size={28} /></div><Empty page title="Không tìm thấy trang này" body="Link có thể đã cũ, hoặc bạn không có quyền xem. Nếu được mời, hãy đăng nhập đúng email nhận lời mời." action={<><LinkButton href="/app">Về trang của tôi</LinkButton><LinkButton href="/" variant="soft">Trang chủ</LinkButton></>} /></div></main>;
}

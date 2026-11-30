'use client';
import { useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { btn, Empty } from '@/components/ui/display';
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error.digest ?? error.message); }, [error]);
  return <main id="main" className="grid min-h-[60dvh] place-items-center p-6"><Empty page icon={<AlertTriangle size={20} />} title="Trang này gặp sự cố" body={<>Dữ liệu của bạn không bị ảnh hưởng. Thử tải lại.{error.digest && <span className="num mt-2 block text-sm">Mã yêu cầu: {error.digest}</span>}</>} action={<button className={btn('primary')} onClick={reset}>Tải lại</button>} /></main>;
}

'use client';
import { useT } from './i18n-client';
import { useEffect, useState } from 'react';
import { btn } from './ui/display';
import { toast } from './ui/toast';
import { pushOffAction, pushOnAction } from '@/modules/auth/actions';

const b64 = (b: ArrayBuffer | null) => btoa(String.fromCharCode(...new Uint8Array(b ?? new ArrayBuffer(0)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const raw = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
/** Opt-in: nothing is requested until the button is pressed. */
export function PushToggle({ publicKey }: { publicKey: string }) { const tr = useT();
  const [st, set] = useState<'loading' | 'unsupported' | 'blocked' | 'off' | 'on' | 'busy'>('loading');
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return set('unsupported');
    if (Notification.permission === 'denied') return set('blocked');
    navigator.serviceWorker.getRegistration('/').then(async (r) => set((await r?.pushManager.getSubscription()) ? 'on' : 'off'), () => set('off'));
  }, []);
  const on = async () => {
    set('busy');
    try {
      if ((await Notification.requestPermission()) !== 'granted') return set(Notification.permission === 'denied' ? 'blocked' : 'off');
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready, s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw(publicKey) });
      const r = await pushOnAction(null, { endpoint: s.endpoint, p256dh: b64(s.getKey('p256dh')), auth: b64(s.getKey('auth')) });
      if (!r.ok) { await s.unsubscribe(); toast.bad(r.message); return set('off'); }
      set('on'); toast.ok(tr('Đã bật trên thiết bị này'));
    } catch { toast.bad(tr('Trình duyệt không bật được thông báo đẩy.')); set('off'); }
  };
  const off = async () => {
    set('busy');
    const s = await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription();
    if (s) { await pushOffAction(null, { endpoint: s.endpoint }); await s.unsubscribe(); }
    set('off'); toast.ok(tr('Đã tắt trên thiết bị này'));
  };
  const text = { loading: '', unsupported: tr('Trình duyệt này không hỗ trợ thông báo đẩy.'), blocked: tr('Bạn đã chặn thông báo. Mở lại trong cài đặt trình duyệt.'), off: tr('Đang tắt trên thiết bị này.'), on: tr('Đang bật trên thiết bị này.'), busy: tr('Đang xử lý…') }[st];
  return <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted" aria-live="polite">{text}</p>{(st === 'off' || st === 'busy') && <button type="button" className={btn('soft', 'md')} disabled={st === 'busy'} onClick={on}>{tr('Bật thông báo đẩy')}</button>}{st === 'on' && <button type="button" className={btn('soft', 'md')} onClick={off}>{tr('Tắt thông báo đẩy')}</button>}</div>;
}

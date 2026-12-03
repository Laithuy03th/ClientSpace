'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

/**
 * A thin bar along the top from the moment a link to another page is clicked until that page is on screen, so a slow
 * network never looks like a dead click. It waits 120 ms before showing, so pages that open at once never flash it.
 * Downloads, new tabs, other sites and links to the same page are left alone.
 */
function Bar() {
  const path = usePathname(), q = useSearchParams()?.toString() ?? '', here = path + '?' + q;
  const [state, set] = useState<'idle' | 'busy' | 'done'>('idle'), seen = useRef(here);
  useEffect(() => {
    if (seen.current === here) return;
    seen.current = here;
    set((s) => (s === 'busy' ? 'done' : 'idle'));
  }, [here]);
  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => set('idle'), state === 'done' ? 300 : 12_000);
    return () => clearTimeout(t);
  }, [state]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname.startsWith('/api/') || (u.pathname === location.pathname && u.search === location.search)) return;
      set('busy');
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);
  return state === 'idle' ? null : <div aria-hidden className={'nav-progress' + (state === 'done' ? ' is-done' : '')} />;
}
export function NavProgress() { return <Suspense fallback={null}><Bar /></Suspense>; }

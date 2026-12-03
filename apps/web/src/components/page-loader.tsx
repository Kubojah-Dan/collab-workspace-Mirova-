'use client';

import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

export default function PageLoader() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(() => pathname === '/');
  const timeout = useRef<number | undefined>(undefined);
  const previousPath = useRef(pathname);

  useEffect(() => {
    const start = () => {
      setVisible(true);
      window.clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => setVisible(false), 8000);
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const link = target.closest('a[href]');
      if (!(link instanceof HTMLAnchorElement) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target === '_blank' || link.origin !== location.origin) return;
      if (link.pathname !== location.pathname && /^\/(documents|whiteboards|workspaces)(\/|$)/.test(link.pathname)) start();
    };
    const onSubmit = (event: SubmitEvent) => {
      if (event.defaultPrevented) return;
      const form = event.target;
      if (!(form instanceof HTMLFormElement) || (form.target && form.target !== '_self')) return;
      // Authentication uses native POST forms followed by a server redirect.
      // Leave in-place async forms unobstructed.
      if (new URL(form.action, location.href).pathname.startsWith('/api/auth/')) {
        sessionStorage.setItem('mirova:show-loader-next-load', '1');
        start();
      }
    };
    const onResourceLoad = () => start();

    document.addEventListener('click', onClick, true);
    document.addEventListener('submit', onSubmit, true);
    window.addEventListener('mirova:load-start', onResourceLoad);
    // Only show a splash on first landing, or when a successful auth redirect loads.
    const afterAuthentication = sessionStorage.getItem('mirova:show-loader-next-load') === '1';
    if (afterAuthentication) {
      sessionStorage.removeItem('mirova:show-loader-next-load');
      setVisible(true);
    }
    if (afterAuthentication || pathname === '/') {
      timeout.current = window.setTimeout(() => setVisible(false), 340);
    }
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', onSubmit, true);
      window.removeEventListener('mirova:load-start', onResourceLoad);
      window.clearTimeout(timeout.current);
    };
  }, [pathname]);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    if (!visible) return;
    const id = window.setTimeout(() => setVisible(false), 120);
    return () => window.clearTimeout(id);
  }, [pathname, visible]);

  return (
    <div className={`page-loader${visible ? ' is-visible' : ''}`} aria-hidden="true">
      <div className="loader-orbit loader-orbit-one" />
      <div className="loader-orbit loader-orbit-two" />
      <div className="loader-mark">
        <Image src="/mirova-logo.svg" alt="" width={88} height={88} priority />
      </div>
      <i className="loader-dash dash-one" /><i className="loader-dash dash-two" />
      <i className="loader-dash dash-three" /><i className="loader-dash dash-four" />
      <i className="loader-dash dash-five" /><i className="loader-dash dash-six" />
      <i className="loader-dash dash-seven" /><i className="loader-dash dash-eight" />
    </div>
  );
}

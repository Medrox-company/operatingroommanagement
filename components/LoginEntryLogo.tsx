'use client';

function attachLoginLogo(host: HTMLDivElement | null) {
  if (!host) return;

  let cancelled = false;
  let unmount: (() => void) | undefined;
  const motion = window.matchMedia('(prefers-reduced-motion: no-preference)');
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    void import('./login-logo-scene').then(({ mountLoginLogo }) => {
      if (!cancelled) unmount = mountLoginLogo(host, motion);
    }).catch(() => {
      // The static brand mark remains available if the optional scene cannot load.
    });
  });
  observer.observe(host);
  return () => {
    cancelled = true;
    observer.disconnect();
    unmount?.();
  };
}

export default function LoginEntryLogo() {
  return (
    <div ref={attachLoginLogo} className="entry-sculpture" aria-hidden="true">
      <span className="entry-symbol" />
    </div>
  );
}

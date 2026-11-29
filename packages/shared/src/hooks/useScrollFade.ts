import { useCallback, useEffect, useState } from 'react';

/**
 * A soft fade at the edge of a scrolling area, ONLY where there is more to scroll to: at the bottom while content continues below, at the top once the person
 * has scrolled down. A list that fits shows no fade, and the fade at the bottom goes away at the end. It is a CSS mask on the scrolling element itself, so it
 * needs no extra element and never covers a control: the content just fades out near the edge. Spread `fadeSx` into the scrolling element's sx and attach `ref`.
 */
export function useScrollFade<T extends HTMLElement>(size = 28): { ref: (node: T | null) => void; fadeSx: Record<string, string> } {
  const [el, setEl] = useState<T | null>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const ref = useCallback((node: T | null) => setEl(node), []);

  useEffect(() => {
    if (!el) return;
    const measure = () => {
      const top = el.scrollTop > 2;
      const bottom = el.scrollHeight - el.clientHeight - el.scrollTop > 2;
      setEdges((prev) => (prev.top === top && prev.bottom === bottom ? prev : { top, bottom }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    // the content can grow without the box changing size (a section opening): watch the children too
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(measure) : null;
    mo?.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener('scroll', measure);
      ro?.disconnect();
      mo?.disconnect();
    };
  }, [el]);

  if (!edges.top && !edges.bottom) return { ref, fadeSx: {} };
  const mask = `linear-gradient(to bottom, ${edges.top ? `transparent 0, #000 ${size * 0.6}px` : '#000 0'}, ${edges.bottom ? `#000 calc(100% - ${size}px), transparent 100%` : '#000 100%'})`;
  return { ref, fadeSx: { maskImage: mask, WebkitMaskImage: mask } };
}

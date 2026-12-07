import { useLayoutEffect } from 'react';

// Entrances: what carries data-reveal rises a little as it comes into view (styles/animations.css). Rules:
//  - nothing the visitor can already see is ever hidden: only what is below the window when the page opens is marked "wait";
//  - nothing is hidden at all unless this script runs, the browser can watch for it, and the visitor has not asked for reduced motion (the setting is followed live);
//  - one entrance each, then the element is left alone; printing shows everything.
// It uses the CSS `translate` property, so it never fights the transforms of hover or parallax.
const CALM = '(prefers-reduced-motion: no-preference)';

export function useReveal(): void {
  useLayoutEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const media = window.matchMedia(CALM);
    let stop: (() => void) | null = null;

    const start = () => {
      const items = [...document.querySelectorAll<HTMLElement>('[data-reveal]')];
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            (entry.target as HTMLElement).dataset.reveal = 'in';
            observer.unobserve(entry.target);
          }
        },
        { rootMargin: '0px 0px -6% 0px' },
      );
      for (const el of items) {
        if (el.getBoundingClientRect().top < window.innerHeight) continue;
        el.dataset.reveal = 'wait';
        observer.observe(el);
      }
      return () => {
        observer.disconnect();
        for (const el of items) el.dataset.reveal = '';
      };
    };

    const apply = () => {
      stop?.();
      stop = media.matches ? start() : null;
    };
    const showAll = () => document.querySelectorAll<HTMLElement>('[data-reveal="wait"]').forEach((el) => (el.dataset.reveal = ''));
    apply();
    media.addEventListener('change', apply);
    window.addEventListener('beforeprint', showAll);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('beforeprint', showAll);
      stop?.();
    };
  }, []);
}

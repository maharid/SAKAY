import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

// A pinned story: a product panel and a list of steps stay in view while a short stretch of the page's own scrolling passes, and the step the visitor has scrolled to is the open one.
// The page's scrolling is never taken over, slowed, snapped or paused: the hook only READS where the story is (one passive scroll listener, one requestAnimationFrame per frame) and writes
//   - which step is open (React state, changes at most once per step),
//   - --u on the story element: a continuous number, the index of the step plus how far through it the visitor is, which the panel's layers use to drift at their own speeds.
//
// Two modes. "sticky" needs a wide, tall window and a visitor who has not asked for reduced motion; everything else is "static": every step is open and shows its own picture inline, and
// nothing follows the scroll. "static" is also what the story is if this hook never runs, so a failure here leaves every step open and readable (without JavaScript the page shows only the
// note in index.html: it is built in the browser). The mode is decided before the first paint.
const PINNED = '(min-width: 62rem) and (min-height: 38rem) and (prefers-reduced-motion: no-preference)';

export type StoryMode = 'sticky' | 'static';

const initialMode = (): StoryMode => (typeof window !== 'undefined' && window.matchMedia(PINNED).matches ? 'sticky' : 'static');

export function usePinnedSteps(count: number): { rootRef: RefObject<HTMLDivElement | null>; mode: StoryMode; active: number } {
  const rootRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<StoryMode>(initialMode);
  const [active, setActive] = useState(0);

  // the mode follows the visitor's settings and the window, live
  useLayoutEffect(() => {
    const media = window.matchMedia(PINNED);
    const sync = () => setMode(media.matches ? 'sticky' : 'static');
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const pin = root?.querySelector<HTMLElement>('[data-pin]');
    if (mode !== 'sticky' || !root || !pin) {
      setActive(0);
      return;
    }
    let frame = 0;
    let last = -1;

    const update = () => {
      frame = 0;
      const box = root.getBoundingClientRect();
      const stuckAt = parseFloat(getComputedStyle(pin).top) || 0; // where the pin sits once it sticks
      const travel = Math.max(1, root.offsetHeight - pin.offsetHeight); // the stretch of scrolling the story lasts
      const progress = Math.max(0, Math.min(1, (stuckAt - box.top) / travel));
      const u = progress * count;
      const current = Math.min(count - 1, Math.floor(u));
      root.style.setProperty('--u', u.toFixed(3));
      if (current !== last) {
        last = current;
        setActive(current);
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    update();

    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
      root.style.removeProperty('--u');
    };
  }, [mode, count]);

  return { rootRef, mode, active };
}

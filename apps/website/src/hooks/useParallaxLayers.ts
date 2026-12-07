import { useLayoutEffect } from 'react';

// Subtle parallax for a few chosen pictures, with no library. An element opts in with data-parallax; data-speed says how much it lags (positive: slower than the page, like something
// farther away) or leads (negative); data-max caps the shift in px. The element's own transform is translate3d(0, var(--py), 0) (components.css); this only writes --py.
//
//  - only on a wide screen (>= 62rem) and only when the visitor has NOT asked for reduced motion: otherwise nothing is ever written and every layer rests where the layout put it;
//    the query is watched, so turning reduced motion on, or narrowing the window, switches it off at once and puts the layers back;
//  - text and controls never carry data-parallax;
//  - one passive scroll listener, one requestAnimationFrame per frame, and only for layers that are near the screen; will-change is set only while a layer is near.
const WIDE_AND_CALM = '(min-width: 62rem) and (prefers-reduced-motion: no-preference)';

interface Layer {
  el: HTMLElement;
  box: HTMLElement; // the still element whose position is measured (the layer's parent: a transformed layer cannot measure itself)
  speed: number;
  max: number;
}

export function useParallaxLayers(): void {
  // a layout effect: the layers are put where they belong before the first paint, so nothing jumps when the page opens
  useLayoutEffect(() => {
    const media = window.matchMedia(WIDE_AND_CALM);
    let stop: (() => void) | null = null;

    const start = () => {
      const layers: Layer[] = [...document.querySelectorAll<HTMLElement>('[data-parallax]')].map((el) => ({
        el,
        box: el.parentElement ?? el,
        speed: Number(el.dataset.speed ?? 0),
        max: Number(el.dataset.max ?? 40),
      }));
      const near = new Set<Layer>();
      let frame = 0;

      const update = () => {
        frame = 0;
        const viewportMiddle = window.innerHeight / 2;
        for (const layer of near) {
          const r = layer.box.getBoundingClientRect();
          const away = r.top + r.height / 2 - viewportMiddle; // below the middle of the screen: positive
          const shift = Math.max(-layer.max, Math.min(layer.max, -away * layer.speed));
          layer.el.style.setProperty('--py', `${shift.toFixed(1)}px`);
        }
      };
      const schedule = () => {
        if (!frame) frame = window.requestAnimationFrame(update);
      };

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            // several layers can share one still box (the hero's phone and its contours): all of them follow it
            for (const layer of layers.filter((l) => l.box === entry.target)) {
              if (entry.isIntersecting) {
                near.add(layer);
                layer.el.style.willChange = 'transform';
              } else {
                near.delete(layer);
                layer.el.style.willChange = '';
              }
            }
          }
          schedule();
        },
        { rootMargin: '25% 0px 25% 0px' },
      );
      new Set(layers.map((l) => l.box)).forEach((box) => observer.observe(box));
      window.addEventListener('scroll', schedule, { passive: true });
      window.addEventListener('resize', schedule, { passive: true });
      // all layers start as "near" and are placed now; the observer then keeps only the ones that really are
      layers.forEach((l) => near.add(l));
      update();

      return () => {
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', schedule);
        observer.disconnect();
        if (frame) window.cancelAnimationFrame(frame);
        for (const l of layers) {
          l.el.style.removeProperty('--py');
          l.el.style.willChange = '';
        }
      };
    };

    const apply = () => {
      stop?.();
      stop = media.matches ? start() : null;
    };
    apply();
    media.addEventListener('change', apply);
    return () => {
      media.removeEventListener('change', apply);
      stop?.();
    };
  }, []);
}

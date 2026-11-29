import { useCallback, useEffect, useState } from 'react';

/**
 * When a chart enters the screen, its marks animate in once (bars grow, meters fill, a line draws, a donut sweeps). See styles/chartMotion.ts for the motion.
 *   'pending'  mounted but not yet visible (an analytics tab that is not open, a chart below the fold): marks wait at their start
 *   'play'     visible: the entrance plays, once; later re-renders and data refreshes do not replay it
 *   'reduced'  the person asked for reduced motion: a short fade only
 *   'idle'     no IntersectionObserver (very old browser): no animation at all, the chart is simply there
 * The ref is a callback ref, so a chart whose element appears later (after its data loads) is still observed.
 */
export type ChartRevealState = 'pending' | 'play' | 'reduced' | 'idle';

function initialState(): ChartRevealState {
  if (typeof window === 'undefined') return 'idle';
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'reduced';
  } catch {}
  return typeof IntersectionObserver === 'undefined' ? 'idle' : 'pending';
}

export function useChartReveal<T extends Element>(threshold = 0.2): { ref: (node: T | null) => void; state: ChartRevealState } {
  const [el, setEl] = useState<T | null>(null);
  const [state, setState] = useState<ChartRevealState>(initialState);
  const ref = useCallback((node: T | null) => setEl(node), []);

  useEffect(() => {
    if (state !== 'pending' || !el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState('play');
          io.disconnect();
        }
      },
      { threshold }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, state, threshold]);

  return { ref, state };
}

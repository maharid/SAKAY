import type { CSSProperties } from 'react';
import { keyframes } from '@mui/material/styles';
import type { ChartRevealState } from '../hooks/useChartReveal';

/**
 * Chart entrance motion for the LGU and TODA portals (2026-11-29). One vocabulary, applied by data attributes on the marks so every chart reads the same:
 *   data-chart-bar     a vertical bar: grows from the baseline          (stagger by --chart-i, capped by the chart)
 *   data-chart-meter   a horizontal meter fill: fills from the left
 *   data-chart-line    an SVG path with pathLength="1": draws from the left
 *   data-chart-arc     an SVG donut segment (stroke-dasharray): sweeps open   (stagger by --chart-i)
 *   data-chart-fade    anything that should just appear (an area fill, the points of a line): fades in after --chart-fade-delay
 * Only transform, opacity and stroke dashes move; nothing that changes layout. 560-800 ms, a decelerating curve, played once when the chart is first seen.
 * Under prefers-reduced-motion every mark only fades in (200 ms).
 */
export const CHART_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';

const grow = keyframes`from { transform: scaleY(0); } to { transform: scaleY(1); }`;
const fill = keyframes`from { transform: scaleX(0); } to { transform: scaleX(1); }`;
const draw = keyframes`from { stroke-dasharray: 1 1; stroke-dashoffset: 1; } to { stroke-dasharray: 1 1; stroke-dashoffset: 0; }`;
const sweep = keyframes`from { stroke-dasharray: 0 1000; }`;
const fade = keyframes`from { opacity: 0; } to { opacity: 1; }`;

const MARKS = '& [data-chart-bar], & [data-chart-meter], & [data-chart-line], & [data-chart-arc], & [data-chart-fade]';

/** The sx of a chart's container, for its state (useChartReveal) */
export function chartRevealSx(state: ChartRevealState): Record<string, unknown> {
  if (state === 'idle') return {};
  if (state === 'reduced') return { [MARKS]: { animation: `${fade} 200ms ease-out backwards` } };
  if (state === 'pending') {
    return {
      '& [data-chart-bar]': { transform: 'scaleY(0)', transformOrigin: '50% 100%' },
      '& [data-chart-meter]': { transform: 'scaleX(0)', transformOrigin: '0 50%' },
      '& [data-chart-line]': { strokeDasharray: '1 1', strokeDashoffset: 1 },
      '& [data-chart-arc]': { strokeDasharray: '0 1000' },
      '& [data-chart-fade]': { opacity: 0 },
    };
  }
  return {
    '& [data-chart-bar]': { transformOrigin: '50% 100%', animation: `${grow} 560ms ${CHART_EASE} backwards`, animationDelay: 'calc(var(--chart-i, 0) * 28ms)' },
    '& [data-chart-meter]': { transformOrigin: '0 50%', animation: `${fill} 600ms ${CHART_EASE} backwards`, animationDelay: 'calc(var(--chart-i, 0) * 40ms)' },
    '& [data-chart-line]': { animation: `${draw} 800ms ${CHART_EASE} backwards` },
    '& [data-chart-arc]': { animation: `${sweep} 700ms ${CHART_EASE} backwards`, animationDelay: 'calc(var(--chart-i, 0) * 90ms)' },
    '& [data-chart-fade]': { animation: `${fade} 400ms ease-out backwards`, animationDelay: 'var(--chart-fade-delay, 0ms)' },
  };
}

/** The stagger index of a mark, capped so a long series never waits more than about a third of a second */
export function chartIndexStyle(index: number, cap = 12): CSSProperties {
  return { ['--chart-i' as string]: Math.min(index, cap) } as CSSProperties;
}

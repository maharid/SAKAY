import type { ReactNode } from 'react';

import type { Screen } from '../../content/screens';

interface FrameProps {
  screen: Screen;
  /** the first image on the page loads at once; the rest wait until they are near the screen */
  eager?: boolean;
  className?: string;
  /** drawn over the screen (the layered parts on the platform stage veil themselves with it) */
  children?: ReactNode;
  /** a few pictures drift gently as the page scrolls (hooks/useParallaxLayers.ts): speed > 0 lags the page, < 0 leads it; max caps the shift in px */
  parallax?: { speed: number; max: number };
}

const parallaxAttributes = (p: FrameProps['parallax']) => (p ? { 'data-parallax': true, 'data-speed': p.speed, 'data-max': p.max } : {});

/**
 * A phone around one real screenshot of a SAKAY app. The frame is only a bezel: it draws no interface of its own, so everything inside it is a captured screen.
 */
export function Phone({ screen, eager = false, className = '', parallax, children }: FrameProps) {
  return (
    <figure className={`phone ${className}`.trim()} {...parallaxAttributes(parallax)}>
      <img
        className="phone__screen"
        src={screen.src}
        alt={screen.alt}
        width={screen.width}
        height={screen.height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={eager ? 'high' : 'auto'}
      />
      {children}
    </figure>
  );
}

/** A browser window around one real screenshot of a SAKAY portal; the bar carries no address, because the portals have no public one */
export function BrowserWindow({ screen, eager = false, className = '', parallax, children }: FrameProps) {
  return (
    <figure className={`browser ${className}`.trim()} {...parallaxAttributes(parallax)}>
      <div className="browser__bar" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <img
        className="browser__screen"
        src={screen.src}
        alt={screen.alt}
        width={screen.width}
        height={screen.height}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
      />
      {children}
    </figure>
  );
}

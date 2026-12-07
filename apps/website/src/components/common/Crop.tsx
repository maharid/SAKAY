import type { CSSProperties } from 'react';

import type { CropBox, Screen } from '../../content/screens';

interface CropProps {
  screen: Screen;
  box: CropBox;
  className?: string;
  style?: CSSProperties;
}

/**
 * A rectangle of one real capture, shown by itself. The same image file the phone shows is placed so that only the rectangle is visible: nothing is redrawn or re-typed.
 * It repeats what the screen beside it already shows, so it is hidden from assistive technology (the screen carries the description).
 */
export function Crop({ screen, box, className = '', style }: CropProps) {
  return (
    <div className={`crop ${className}`.trim()} style={{ aspectRatio: `${box.w} / ${box.h}`, ...style }} aria-hidden="true">
      <img
        className="crop__img"
        src={screen.src}
        alt=""
        width={screen.width}
        height={screen.height}
        loading="lazy"
        decoding="async"
        style={{ width: `${(screen.width / box.w) * 100}%`, left: `${(-box.x / box.w) * 100}%`, top: `${(-box.y / box.h) * 100}%` }}
      />
    </div>
  );
}

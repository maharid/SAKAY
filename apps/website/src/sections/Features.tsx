import type { CropBox } from '../content/screens';
import type { CSSProperties } from 'react';

import { Crop } from '../components/common/Crop';
import { Phone } from '../components/common/DeviceFrames';
import { RoleIcon } from '../components/common/RoleIcon';
import { BENTO, LANGUAGE_NOTE } from '../content/features';
import { SCREENS } from '../content/screens';
import type { Screen } from '../content/screens';

/** A piece of a real screen, set at a given place and size inside a card (left/top/width in % of the card's art area) */
function Piece({ screen, box, left, top, width, speed }: { screen: Screen; box: CropBox; left: number; top: number; width: number; speed?: number }) {
  const drift = speed ? { 'data-parallax': true, 'data-speed': speed, 'data-max': 12 } : {};
  return (
    <div className="bento__piece" style={{ left: `${left}%`, top: `${top}%`, width: `${width}%` } as CSSProperties} {...drift}>
      <Crop screen={screen} box={box} className="bento__crop" />
    </div>
  );
}

// the pieces of the screens (a rectangle of the capture, in its own pixels; every one is cut from the real screen, never redrawn)
const FIELDS: CropBox = { x: 20, y: 136, w: 740, h: 280 };
const CHOICES: CropBox = { x: 20, y: 456, w: 780, h: 228 };
const TOGGLE: CropBox = { x: 24, y: 984, w: 814, h: 170 };
const SHARED_INFO: CropBox = { x: 36, y: 1300, w: 790, h: 130 };
const ESTIMATE: CropBox = { x: 24, y: 1596, w: 814, h: 116 };
const REQUEST: CropBox = { x: 34, y: 410, w: 786, h: 150 };
const HISTORY: CropBox = { x: 36, y: 232, w: 790, h: 412 };
const EARNINGS: CropBox = { x: 40, y: 176, w: 780, h: 450 };

export default function Features() {
  return (
    <section id="features" className="section features" aria-labelledby="features-title">
      <div className="container">
        <header className="section__head" data-reveal="">
          <h2 id="features-title">What the apps do today</h2>
          <p className="lead">Every card shows something the working apps do today.</p>
        </header>

        <div className="bento">
          <article className="bento__card bento__card--pickup" data-reveal="" style={{ '--reveal-i': 0 } as CSSProperties}>
            <div className="bento__text">
              <h3>{BENTO.pickup.title}</h3>
              <p>{BENTO.pickup.body}</p>
            </div>
            <div className="bento__art" aria-hidden="true">
              <Piece screen={SCREENS.setPlace} box={FIELDS} left={2} top={0} width={80} speed={0.05} />
              <Piece screen={SCREENS.setPlace} box={CHOICES} left={18} top={56} width={80} speed={0.05} />
            </div>
          </article>

          <article className="bento__card bento__card--shared bento__card--tint" data-reveal="" style={{ '--reveal-i': 1 } as CSSProperties}>
            <div className="bento__text">
              <h3>{BENTO.shared.title}</h3>
              <p>{BENTO.shared.body}</p>
            </div>
            <div className="bento__art" aria-hidden="true">
              <Piece screen={SCREENS.newTripShared} box={TOGGLE} left={4} top={6} width={84} speed={0.05} />
              <Piece screen={SCREENS.newTripShared} box={SHARED_INFO} left={12} top={56} width={84} speed={0.05} />
            </div>
          </article>

          <article className="bento__card bento__card--tracking" data-reveal="" style={{ '--reveal-i': 2 } as CSSProperties}>
            <div className="bento__text">
              <h3>{BENTO.tracking.title}</h3>
              <p>{BENTO.tracking.body}</p>
            </div>
            <div className="bento__glow" aria-hidden="true" />
            <Phone screen={SCREENS.inTrip} className="bento__phone bento__phone--tall" parallax={{ speed: 0.06, max: 26 }} />
          </article>

          <article className="bento__card bento__card--fare" data-reveal="" style={{ '--reveal-i': 0 } as CSSProperties}>
            <div className="bento__text">
              <h3>{BENTO.fare.title}</h3>
              <p>{BENTO.fare.body}</p>
            </div>
            <div className="bento__glow" aria-hidden="true" />
            <Phone screen={SCREENS.newTripShared} className="bento__phone bento__phone--wide" parallax={{ speed: 0.06, max: 26 }} />
            <div className="bento__art bento__art--fare" aria-hidden="true">
              <Piece screen={SCREENS.newTripShared} box={ESTIMATE} left={0} top={0} width={100} />
            </div>
          </article>

          <article className="bento__card bento__card--dispatch bento__card--tint" data-reveal="" style={{ '--reveal-i': 0 } as CSSProperties}>
            <div className="bento__text">
              <h3 className="bento__big">{BENTO.dispatch.title}</h3>
              <p>{BENTO.dispatch.body}</p>
            </div>
            <div className="bento__art bento__art--dispatch" aria-hidden="true">
              <Piece screen={SCREENS.driverRequest} box={REQUEST} left={4} top={36} width={92} />
            </div>
          </article>

          <article className="bento__card bento__card--records" data-reveal="" style={{ '--reveal-i': 1 } as CSSProperties}>
            <div className="bento__text">
              <RoleIcon role="records" className="bento__icon" />
              <h3>{BENTO.records.title}</h3>
              <p>{BENTO.records.body}</p>
            </div>
            <div className="bento__glow" aria-hidden="true" />
            <div className="bento__art bento__art--records" aria-hidden="true">
              {/* the passenger's history and the driver's earnings: the two records the card speaks of */}
              <Piece screen={SCREENS.passengerHistory} box={HISTORY} left={0} top={0} width={92} speed={0.05} />
              <Piece screen={SCREENS.driverEarnings} box={EARNINGS} left={14} top={53} width={82} speed={0.05} />
            </div>
          </article>
        </div>

        <p className="features__note">{LANGUAGE_NOTE}</p>
      </div>
    </section>
  );
}

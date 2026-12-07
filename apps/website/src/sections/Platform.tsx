import type { CSSProperties } from 'react';

import { Crop } from '../components/common/Crop';
import { BrowserWindow, Phone } from '../components/common/DeviceFrames';
import { RoleIcon } from '../components/common/RoleIcon';
import { PARTS } from '../content/platform';
import type { Part } from '../content/platform';
import { SCREENS } from '../content/screens';
import PlatformReach from './PlatformReach';

/** the picture of a part: its real screen large, cut by the card's edge, and one readable piece of that same screen beside it */
function PartArt({ part }: { part: Part }) {
  const screen = SCREENS[part.screen];
  const isPhone = part.role === 'driver' || part.role === 'passenger';
  return (
    <div className={`part__art part__art--${isPhone ? 'phone' : 'window'}`}>
      <div className="part__glow" aria-hidden="true" />
      {isPhone ? (
        <Phone screen={screen} className="part__device" parallax={{ speed: 0.05, max: 22 }} />
      ) : (
        <BrowserWindow screen={screen} className="part__device" parallax={{ speed: 0.04, max: 20 }} />
      )}
      <div className="part__piece" aria-hidden="true" data-parallax data-speed="-0.06" data-max="14">
        <Crop screen={screen} box={part.piece} className="part__crop" />
      </div>
    </div>
  );
}

/** One part of SAKAY as a card: who it is for, the links of the chain it carries out (numbered in the chain's order), what else only it does, and its real screen */
function PartCard({ part, order }: { part: Part; order: number }) {
  return (
    <article className={`part part--${part.role}`} data-reveal="" style={{ '--reveal-i': order } as CSSProperties}>
      <div className="part__text">
        <header className="part__head">
          <span className="part__icon">
            <RoleIcon role={part.role} />
          </span>
          <div>
            <h3>{part.name}</h3>
            <p className="part__reach">{part.reach}</p>
          </div>
        </header>

        <ol className="part__links">
          {part.links.map((link) => (
            <li key={link.n} className="part__link" value={link.n}>
              <span className="part__n" aria-hidden="true">
                {link.n}
              </span>
              <div>
                <h4>{link.title}</h4>
                <p>{link.body}</p>
              </div>
            </li>
          ))}
        </ol>

        {part.also.length > 0 && (
          <ul className="part__also" aria-label={`Also in the ${part.name}`}>
            {part.also.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
      </div>
      <PartArt part={part} />
    </article>
  );
}

// the five links of the chain in their order, read from the same titles the cards carry
const CHAIN = PARTS.flatMap((part) => part.links).sort((a, b) => a.n - b.n);

export default function Platform() {
  return (
    <section id="platform" className="section platform" aria-labelledby="platform-title">
      <div className="container">
        <header className="section__head" data-reveal="">
          <h2 id="platform-title">Four parts, one chain</h2>
          <p className="lead">
            SAKAY is two apps on phones and two portals in the browser. They depend on one another in a fixed order: the LGU accredits a TODA, the TODA endorses its drivers, the LGU
            verifies them, and only then can a driver go online. Follow the numbers.
          </p>
        </header>

        {/* the order at a glance: the cards group the links by who does them, this line gives them in the order they happen */}
        <ol className="chain-line" aria-label="The chain, in order" data-reveal="">
          {CHAIN.map((link) => (
            <li key={link.n} className="chain-line__link">
              <span className="chain-line__n" aria-hidden="true">
                {link.n}
              </span>
              <span>{link.title}</span>
            </li>
          ))}
        </ol>

        <div className="parts">
          {PARTS.map((part, index) => (
            <PartCard key={part.role} part={part} order={index % 2} />
          ))}
          <PlatformReach />
        </div>
      </div>
    </section>
  );
}

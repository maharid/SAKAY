import type { CSSProperties } from 'react';

import { PLATFORM_APPS, usableAppUrl } from '../config/platformApps';
import type { PlatformApp } from '../config/platformApps';

import driverIllustration from '../assets/brand/driver-illustration.webp';
import totoHead from '../assets/brand/toto-head.webp';
import wordmarkOrange from '../assets/brand/sakay-wordmark-orange.svg';

/** The mark of each entry: Toto for the passenger, the driver on his tricycle for the driver (both existing SAKAY illustrations), and the portals' own lockup (the wordmark with the role the portals print under it) */
function Mark({ app }: { app: PlatformApp }) {
  if (app.id === 'passenger') return <img className="tile__art" src={totoHead} alt="" width="800" height="800" loading="lazy" decoding="async" />;
  if (app.id === 'driver') return <img className="tile__art" src={driverIllustration} alt="" width="640" height="507" loading="lazy" decoding="async" />;
  return (
    <div className="tile__lockup" aria-hidden="true">
      <img src={wordmarkOrange} alt="" width="110" height="26" loading="lazy" decoding="async" />
      <span>{app.id === 'toda' ? 'TODA ADMIN' : 'LGU ADMIN'}</span>
    </div>
  );
}

function ArrowUpRight() {
  return (
    <svg className="tile__arrow" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
      <path d="M6 14 14 6M7 6h7v7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Tile({ app }: { app: PlatformApp }) {
  const href = usableAppUrl(app.url);
  const descId = `tile-desc-${app.id}`;
  const inner = (
    <>
      <Mark app={app} />
      <div className="tile__text">
        <h3>{app.name}</h3>
        <p className="tile__audience">{app.audience}</p>
        <p id={descId} className="tile__desc">
          {app.description}
        </p>
      </div>
    </>
  );

  // an entry with a usable address is one link (the whole tile); an entry without one is plain text and cannot be focused or activated
  if (href) {
    return (
      <a className="tile" href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${app.label} in a new tab`} aria-describedby={descId}>
        {inner}
        <p className="tile__action">
          {app.action}
          <ArrowUpRight />
        </p>
      </a>
    );
  }
  return (
    <div className="tile tile--pending" role="group" aria-label={`${app.label}: link not available yet`} aria-describedby={descId}>
      {inner}
      <p className="tile__action tile__action--pending">Link not available yet</p>
    </div>
  );
}

export default function OpenSakay() {
  // the lead says only what is true now: while no address is known nothing opens, so it does not say that anything does
  const live = PLATFORM_APPS.filter((app) => usableAppUrl(app.url)).length;
  const lead =
    live === PLATFORM_APPS.length
      ? 'One way in for each role. Each opens the deployed app in a new tab.'
      : live === 0
        ? 'The four apps are listed here, one for each role. Each link is added when its address is published.'
        : 'One way in for each role. Each opens in a new tab as soon as its link is available.';
  return (
    <section id="open" className="section open" aria-labelledby="open-title">
      <div className="container">
        <div className="panel">
          <div className="panel__contours" aria-hidden="true" data-parallax data-speed="0.1" data-max="30" />
          <div className="panel__body">
            <header className="panel__head" data-reveal="">
              <h2 id="open-title">Open SAKAY</h2>
              <p className="panel__lead">{lead}</p>
            </header>

            <ul className="tiles">
              {PLATFORM_APPS.map((app, index) => (
                <li key={app.id} data-reveal="" style={{ '--reveal-i': index } as CSSProperties}>
                  <Tile app={app} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

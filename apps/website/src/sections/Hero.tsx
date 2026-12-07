import { Phone } from '../components/common/DeviceFrames';
import { SCREENS } from '../content/screens';
import { SITE } from '../config/site';

export default function Hero() {
  return (
    <section id="top" className="hero" aria-labelledby="hero-title">
      {/* the atmosphere: a warm light, two soft clouds and the topographic lines of the splash screen, behind everything */}
      <div className="hero__atmos" aria-hidden="true">
        <div className="hero__contours" data-parallax data-speed="0.12" data-max="40" />
      </div>

      <div className="container hero__text">
        <h1 id="hero-title">Tricycle booking for Calapan City.</h1>
        <p className="hero__lead">SAKAY connects commuters with verified drivers of accredited TODAs.</p>
        <div className="hero__actions">
          <a className="btn btn--accent btn--large" href="#open">
            Open SAKAY
          </a>
          <a className="btn btn--ghost btn--large" href="#how-it-works">
            See how it works
          </a>
        </div>
        <p className="hero__status">
          A capstone project of {SITE.institution} ({SITE.period}).
        </p>
      </div>

      {/* the product: three real app screens, the middle one in front, rising from the lower edge of the first screen, which cuts them */}
      <div className="container hero__stage">
        <div className="hero__phones">
          <Phone screen={SCREENS.setPlace} className="hero__phone hero__phone--left" parallax={{ speed: 0.16, max: 36 }} />
          <Phone screen={SCREENS.driverRequest} className="hero__phone hero__phone--right" parallax={{ speed: 0.16, max: 36 }} />
          <Phone screen={SCREENS.heroSearching} eager className="hero__phone hero__phone--center" parallax={{ speed: 0.07, max: 26 }} />
        </div>
      </div>
    </section>
  );
}

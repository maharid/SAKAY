import type { CSSProperties } from 'react';

import { Crop } from '../components/common/Crop';
import { Phone } from '../components/common/DeviceFrames';
import { SCREENS } from '../content/screens';
import { STEPS } from '../content/steps';
import type { Step } from '../content/steps';
import { usePinnedSteps } from '../hooks/usePinnedSteps';

/** the pieces of one step's screen, lifted out beside the phone */
function Pieces({ step, index }: { step: Step; index: number }) {
  const screen = SCREENS[step.screen];
  return (
    <>
      {step.pieces.map((piece, order) => (
        <div
          key={piece.box.y}
          className="story__piece"
          style={{ top: `${piece.top}%`, '--i': index, '--k': order === 0 ? 70 : 130, '--shift': piece.shift, '--fw': (piece.box.w / screen.width) * 1.3 } as CSSProperties}
        >
          <Crop screen={screen} box={piece.box} className="story__crop" />
        </div>
      ))}
    </>
  );
}

export default function HowItWorks() {
  const { rootRef, mode, active } = usePinnedSteps(STEPS.length);

  return (
    <section id="how-it-works" className="section how" aria-labelledby="how-title">
      <div className="container">
        <header className="section__head" data-reveal="">
          <h2 id="how-title">How a ride works in SAKAY</h2>
          <p className="lead">
            The passenger’s side, from setting a pickup to rating the driver, on screens from the working apps, running with demonstration data. Two steps show the driver’s screen, and say so.
          </p>
        </header>

        <div ref={rootRef} className="story story--how" data-mode={mode}>
          <div className="story__pin" data-pin>
            {/* the product: one phone, as in the reference's large visual; its screen follows the open step, and pieces of that screen open out beside it */}
            <div className="story__stage">
              <div className="story__panel">
                <div className="story__device story__device--stage">
                  <figure className="phone story__phone">
                    <div className="phone__stack">
                      {STEPS.map((step, index) => (
                        <img
                          key={step.screen}
                          className="phone__layer"
                          src={SCREENS[step.screen].src}
                          alt={index === active ? SCREENS[step.screen].alt : ''}
                          width={SCREENS[step.screen].width}
                          height={SCREENS[step.screen].height}
                          loading="lazy"
                          decoding="async"
                          data-active={index === active}
                        />
                      ))}
                    </div>
                  </figure>
                  {STEPS.map((step, index) => (
                    <div key={step.title} className="story__pieces" data-active={index === active}>
                      <Pieces step={step} index={index} />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* the six steps: the open one is a tinted card with its words, the others are one line each */}
            <ol className="story__steps" aria-label="The six steps of a ride, in order">
              {STEPS.map((step, index) => {
                const state = index < active ? 'done' : index === active ? 'current' : 'next';
                return (
                  <li key={step.title} className="story__step" data-state={state}>
                    <span className="story__marker" aria-hidden="true">
                      {index + 1}
                    </span>
                    <div className="story__text">
                      <h3 className="story__title">{step.title}</h3>
                      <div className="story__more">
                        <div className="story__more-inner">
                          <p className="story__body">{step.body}</p>
                          <p className="story__source">Screen from the {step.app}</p>
                        </div>
                      </div>
                    </div>
                    {/* on a small screen, or with reduced motion, each step carries its own phone (and, on a wide screen, the pieces of its screen) */}
                    <div className="story__visual story__visual--phone">
                      <div className="story__device">
                        <Phone screen={SCREENS[step.screen]} className="story__phone" />
                        <div className="story__pieces">
                          <Pieces step={step} index={index} />
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

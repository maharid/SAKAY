import type { CSSProperties } from 'react';

import totoOnTricycle from '../assets/brand/toto-on-tricycle.webp';

// The three figures are the project's own survey (the SAKAY paper): context for the problem SAKAY was built to address, never a result of it.
const FIGURES = [
  { value: '84%', unit: '', text: 'of 50 surveyed commuters mainly rely on roadside hailing.' },
  { value: '88%', unit: '', text: 'of those commuters had been refused a ride because the destination was too far or not profitable enough.' },
  { value: '30–45', unit: ' min', text: 'of idle waiting off-peak, reported by all 25 surveyed drivers under first-in, first-out terminal queues.' },
] as const;

export default function Problem() {
  return (
    <section id="problem" className="section why" aria-labelledby="problem-title">
      <div className="container">
        <header className="why__head" data-reveal="">
          <h2 id="problem-title">A ride still starts with hailing or a queue.</h2>
          <p className="why__lead">
            In Calapan City, commuters wave down a tricycle on the road (locally, “para”) or line up at a TODA terminal. That works for many trips. It also leaves gaps that the
            people involved describe themselves.
          </p>
        </header>

        <ul className="why__figures">
          {FIGURES.map((figure, index) => (
            <li key={figure.value} className="why__figure" data-reveal="" style={{ '--reveal-i': index } as CSSProperties}>
              <p className="why__value">
                {figure.value}
                {figure.unit && <small>{figure.unit}</small>}
              </p>
              <p className="why__text">{figure.text}</p>
            </li>
          ))}
        </ul>

        {/* two equal columns that start on one line: what the records add, and where SAKAY stands beside what already exists */}
        <div className="why__body">
          <div className="why__records" data-reveal="">
            <h3 className="why__title">The records tell the same story.</h3>
            <p className="why__prose">
              Driver verification and monitoring still rely on identification stickers and paper or spreadsheet records, so TODAs and the LGU have little history to plan from.
            </p>
          </div>

          <div className="why__stance" data-reveal="" style={{ '--reveal-i': 1 } as CSSProperties}>
            <div>
              <h3 className="why__title">Alongside the TODA.</h3>
              <p className="why__prose">SAKAY adds a booking option beside roadside hailing and TODA terminals, and keeps the TODA at the center.</p>
            </div>
            <img className="why__toto" src={totoOnTricycle} alt="" width="1024" height="827" loading="lazy" decoding="async" />
          </div>
        </div>

        <p className="why__source">Source: survey of 50 randomly selected commuters and 25 tricycle drivers in Calapan City, SAKAY capstone paper (August 2026).</p>
      </div>
    </section>
  );
}

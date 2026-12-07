import { REACH } from '../content/platform';

/** Where both portals do the same kind of work, and how far each one reaches: the TODA to its drivers, the LGU to the whole city. Both on show at once, no tabs. */
export default function PlatformReach() {
  return (
    <section className="reach" aria-labelledby="reach-title" data-reveal="">
      <header className="reach__head">
        <h3 id="reach-title">Where both portals do the same kind of work</h3>
        <p>Each keeps to its own reach: the TODA to its drivers, the LGU to the whole city.</p>
      </header>
      <ul className="reach__list">
        {REACH.map((row) => (
          <li key={row.job} className="reach__row">
            <h4 className="reach__job">{row.job}</h4>
            <div className="reach__side">
              <p className="reach__who">TODA portal</p>
              <p className="reach__what">{row.toda}</p>
            </div>
            <div className="reach__side">
              <p className="reach__who">LGU portal</p>
              <p className="reach__what">{row.lgu}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

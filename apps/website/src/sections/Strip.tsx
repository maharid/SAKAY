import { RoleIcon } from '../components/common/RoleIcon';
import type { RoleIconKind } from '../components/common/RoleIcon';

const PARTS: readonly { role: RoleIconKind; name: string }[] = [
  { role: 'passenger', name: 'Passenger app' },
  { role: 'driver', name: 'Driver app' },
  { role: 'toda', name: 'TODA portal' },
  { role: 'lgu', name: 'LGU portal' },
];

/** The four parts of SAKAY in a row under the first screen (the place a logo row takes in the reference). Only SAKAY's own parts: no partner, no endorsement. */
export default function Strip() {
  return (
    <section className="strip" aria-label="The four parts of SAKAY">
      <div className="container strip__inner" data-reveal="">
        <p className="strip__text">One platform for the four parts of local tricycle transport.</p>
        <ul className="strip__parts">
          {PARTS.map((part) => (
            <li key={part.role} className="strip__part">
              <RoleIcon role={part.role} />
              <span>{part.name}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

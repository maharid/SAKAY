import type { CSSProperties } from 'react';

import { RoleIcon } from '../components/common/RoleIcon';
import type { RoleIconKind } from '../components/common/RoleIcon';

// The statistics row of the reference: four cards of two heights standing on one line; the group's name takes the place of the number. No figure is claimed for any group.
const AUDIENCES: readonly { who: string; role: RoleIconKind; tone: 'tint' | 'sand'; what: string }[] = [
  {
    who: 'Passengers',
    role: 'passenger',
    tone: 'tint',
    what: 'Request a ride from where you are, see the fare estimate before you book, follow the trip on a map and keep a record of your rides. In a Shared ride, each booking pays its own fare, and never more than the Solo fare if nobody is matched.',
  },
  {
    who: 'Tricycle drivers',
    role: 'driver',
    tone: 'sand',
    what: 'Receive booking requests as another source of trips beside the terminal queue. Each trip’s fare is recorded, and earnings are shown by week and month.',
  },
  {
    who: 'TODA organizations',
    role: 'toda',
    tone: 'tint',
    what: 'Review driver applications and keep the member roster in one place, see your drivers and trips as they happen, and send announcements to your drivers.',
  },
  {
    who: 'LGU administrators',
    role: 'lgu',
    tone: 'sand',
    what: 'Watch live trips, verify drivers after their TODA endorses them, set the fare rule and the service area, and read analytics and an audit log of who did what.',
  },
];

export default function Benefits() {
  return (
    <section id="benefits" className="section benefits" aria-labelledby="benefits-title">
      <div className="container">
        <header className="section__head" data-reveal="">
          <h2 id="benefits-title">What each group can do with it</h2>
          <p className="lead">What each part of SAKAY lets people do.</p>
        </header>

        <ul className="audiences">
          {AUDIENCES.map((audience, index) => (
            <li key={audience.who} className={`audience audience--${audience.role} audience--${audience.tone}`} data-reveal="" style={{ '--reveal-i': index } as CSSProperties}>
              <h3>{audience.who}</h3>
              <span className="audience__icon">
                <RoleIcon role={audience.role} />
              </span>
              <p>{audience.what}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

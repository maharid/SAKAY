import { SITE } from '../config/site';

export default function Status() {
  return (
    <section id="status" className="section status" aria-labelledby="status-title">
      <div className="container status__layout">
        <header className="status__head" data-reveal="">
          <h2 id="status-title">A capstone platform for Calapan City.</h2>
          <p className="status__lead">SAKAY is a developed system for the city’s tricycle transport: two apps and two portals that work together.</p>
        </header>

        <ul className="status__list" data-reveal="">
          <li>
            A capstone project of the {SITE.school}, {SITE.institution}, for the {SITE.program} ({SITE.period}).
          </li>
          <li>Working apps and portals, tried out with demonstration data and sample accounts.</li>
          <li>Designed to work alongside TODA operations, roadside hailing and terminals.</li>
        </ul>
      </div>
    </section>
  );
}

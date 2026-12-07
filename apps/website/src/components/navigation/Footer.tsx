import { PLATFORM_APPS, usableAppUrl } from '../../config/platformApps';
import { NAV, SITE, hasContactEmail, inquiryHref } from '../../config/site';

import wordmark from '../../assets/brand/sakay-wordmark-warm.svg';

/** The close of the page: who SAKAY is and every way onward, then the wordmark as wide as the window, cut by the lower edge */
export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="site-footer__contours" aria-hidden="true" />

      <div className="container site-footer__top">
        <div className="site-footer__id">
          <p className="site-footer__statement">Tricycle booking for Calapan City.</p>
          <p className="site-footer__about">
            {SITE.expansion}. A capstone project of the {SITE.school}, {SITE.institution}, {SITE.period}.
          </p>
        </div>

        <nav className="site-footer__col" aria-labelledby="footer-explore">
          <h2 id="footer-explore" className="site-footer__heading">
            Explore
          </h2>
          <ul>
            {NAV.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`}>{item.label}</a>
              </li>
            ))}
          </ul>
        </nav>

        <nav className="site-footer__col" aria-labelledby="footer-apps">
          <h2 id="footer-apps" className="site-footer__heading">
            Open SAKAY
          </h2>
          <ul>
            {PLATFORM_APPS.map((app) => {
              const href = usableAppUrl(app.url);
              return (
                <li key={app.id}>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Open the ${app.label} in a new tab`}>
                      {app.label}
                    </a>
                  ) : (
                    <span>{app.label}: not available yet</span>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="site-footer__col site-footer__col--contact">
          <h2 className="site-footer__heading">Contact</h2>
          <ul>
            {hasContactEmail && (
              <li>
                <a className="site-footer__mail" href={inquiryHref}>
                  {SITE.contactEmail}
                </a>
              </li>
            )}
            <li>
              <a href="#top">Back to top</a>
            </li>
          </ul>
        </div>
      </div>

      <div className="container">
        <p className="site-footer__note">
          Screenshots show the working apps with demonstration data. Map images use data from OpenStreetMap, © OpenStreetMap contributors.
        </p>
      </div>

      <div className="site-footer__mark">
        <img src={wordmark} alt="SAKAY" width="2471" height="584" loading="lazy" decoding="async" />
      </div>
    </footer>
  );
}

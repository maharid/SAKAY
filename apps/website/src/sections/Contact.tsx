import { SITE, hasContactEmail, inquiryHref } from '../config/site';

import totoHead from '../assets/brand/toto-head.webp';

export default function Contact() {
  return (
    <section id="contact" className="section contact" aria-labelledby="contact-title">
      <div className="container">
        <div className="contact__panel">
          <div className="contact__copy" data-reveal="">
            <h2 id="contact-title">Questions, feedback or a project inquiry?</h2>
            {hasContactEmail ? (
              <>
                <p className="contact__lead">Write to the SAKAY team. Tell us who you are and what you would like to know.</p>
                <a className="btn btn--ink btn--large" href={inquiryHref}>
                  {SITE.contactEmail}
                </a>
              </>
            ) : (
              <p className="contact__lead">Contact details for the SAKAY team will be published here.</p>
            )}
            <p className="contact__team">
              A capstone project of the {SITE.school}, {SITE.institution}
            </p>
          </div>

          <img className="contact__toto" src={totoHead} alt="" width="800" height="800" loading="lazy" decoding="async" data-reveal="" />
        </div>
      </div>
    </section>
  );
}

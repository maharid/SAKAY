import { useEffect, useRef, useState } from 'react';

import { NAV } from '../../config/site';

import wordmarkOrange from '../../assets/brand/sakay-wordmark-orange.svg';

const DESKTOP_QUERY = '(min-width: 62rem)';

/** The section whose heading is nearest the middle of the screen, so the header can show where the visitor is */
function useActiveSection(ids: readonly string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [ids]);
  return active;
}

// every section with an id is watched, so the header highlights nothing while the visitor is in one it does not link to (the platform access area, the first screen)
const SECTION_IDS = ['top', 'features', 'problem', 'how-it-works', 'platform', 'benefits', 'open', 'status', 'contact'];

export default function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const active = useActiveSection(SECTION_IDS);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The menu is a dropdown below the header on small screens: Escape closes it and returns to its button; it closes when the screen becomes wide.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    const media = window.matchMedia(DESKTOP_QUERY);
    const onWide = () => {
      if (media.matches) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    media.addEventListener('change', onWide);
    return () => {
      document.removeEventListener('keydown', onKey);
      media.removeEventListener('change', onWide);
    };
  }, [open]);

  return (
    <header className="site-header" data-solid={scrolled || open}>
      <div className="container site-header__inner">
        <a className="site-header__brand" href="#top" aria-label="SAKAY, back to the top" onClick={() => setOpen(false)}>
          <img className="site-header__mark" src={wordmarkOrange} alt="" width="112" height="26" />
        </a>

        <nav id="site-nav" className="site-nav" aria-label="Primary" data-open={open}>
          <ul className="site-nav__list">
            {NAV.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="site-nav__link" aria-current={active === item.id ? 'location' : undefined} onClick={() => setOpen(false)}>
                  {item.label}
                </a>
              </li>
            ))}
            <li className="site-nav__cta">
              <a className="btn btn--ink" href="#open" onClick={() => setOpen(false)}>
                Open SAKAY
              </a>
            </li>
          </ul>
        </nav>

        <a className="btn btn--ink btn--small site-header__cta" href="#open">
          Open SAKAY
        </a>

        <button ref={toggleRef} type="button" className="menu-toggle" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen((v) => !v)}>
          <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
          <span className="menu-toggle__bars" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

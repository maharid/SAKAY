import type { ReactNode } from 'react';

export type RoleIconKind = 'passenger' | 'driver' | 'toda' | 'lgu' | 'records';

// One small set, drawn on a 24-unit grid with one stroke (1.75, round ends): the four parts of SAKAY, and one for trip records. The icons carry no meaning of their own (the name is always beside them), so they are hidden from assistive technology.
const PATHS: Record<RoleIconKind, ReactNode> = {
  passenger: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-4 3.6-6 7-6s6.2 2 7 6" />
    </>
  ),
  driver: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2" />
      <path d="M12 14v6M4.5 10.5 10 12M19.5 10.5 14 12" />
    </>
  ),
  toda: (
    <>
      <circle cx="12" cy="8" r="2.5" />
      <circle cx="5.5" cy="9.5" r="2" />
      <circle cx="18.5" cy="9.5" r="2" />
      <path d="M8 19c0-3 1.8-4.5 4-4.5s4 1.5 4 4.5M2 18c0-2.4 1.4-3.6 3.5-3.6M22 18c0-2.4-1.4-3.6-3.5-3.6" />
    </>
  ),
  records: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <path d="M9 8.5h6M9 12h6M9 15.5h3" />
    </>
  ),
  lgu: (
    <>
      <path d="m3 9 9-5 9 5" />
      <path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" />
    </>
  ),
};

export function RoleIcon({ role, className = '' }: { role: RoleIconKind; className?: string }) {
  return (
    <svg className={`role-icon ${className}`.trim()} viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[role]}
    </svg>
  );
}

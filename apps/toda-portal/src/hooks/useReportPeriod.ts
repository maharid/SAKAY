import { useState } from 'react';
import { scopeRange, shiftAnchor, todayKey } from '@sakay/shared';
import type { PeriodChoice, ScopeRange } from '@sakay/shared';

export interface ReportPeriodState {
  scope: PeriodChoice;
  /** a day inside the chosen period ("YYYY-MM-DD", Manila) */
  anchor: string;
  /** the dates of the chosen day / week / month; null for all time */
  range: ScopeRange | null;
  /** "Fri, Oct 30, 2026" / "Oct 26 - Nov 1, 2026" / "October 2026" / "All time" */
  label: string;
  setScope: (scope: PeriodChoice) => void;
  setAnchor: (anchor: string) => void;
  /** one period back / forward */
  step: (delta: number) => void;
  /** back to the period that contains today */
  today: () => void;
  /** a period that has not started yet has nothing to show: forward stops at the one that contains today */
  canStepForward: boolean;
}

/**
 * Decision D-P6 (panel: "kapag day lang, 1 day lang ang makikita; kapag week, 1 week"), the same rule as the LGU portal: a report shows ONE day, week or month that the
 * person steps through, or all the records.
 */
export function useReportPeriod(initial: PeriodChoice): ReportPeriodState {
  const [scope, setScope] = useState<PeriodChoice>(initial);
  const [anchor, setAnchor] = useState<string>(todayKey());
  const range = scope === 'all' ? null : scopeRange(scope, anchor);

  return {
    scope,
    anchor,
    range,
    label: range ? range.label : 'All time',
    setScope: (next) => {
      setScope(next);
      setAnchor(todayKey());
    },
    setAnchor,
    step: (delta) => scope !== 'all' && setAnchor((a) => shiftAnchor(scope, a, delta)),
    today: () => setAnchor(todayKey()),
    canStepForward: range !== null && range.to < todayKey(),
  };
}

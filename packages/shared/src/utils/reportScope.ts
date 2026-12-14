import { addDaysToKey, isCancelledBooking, isCompletedBooking, isFareCollected, isNoDriverBooking, isSharedBooking, keyToUtc, manilaDateKey, manilaHour, pct, volumeByPeriod } from './transportAnalytics';
import type { BookingLike, VolumeRow } from './transportAnalytics';

/**
 * One day, one week, one month (panel comment, decision D-P6: "kapag day lang, 1 day lang ang makikita. Kapag week edi 1 week").
 *
 * The analytics used to show "Daily" as the last 14 days, "Weekly" as the last 8 weeks and "Monthly" as the last 6 months. Now the report period is chosen as ONE period:
 *   day    the chosen day, shown hour by hour
 *   week   the Monday - Sunday week that contains the chosen day, shown day by day
 *   month  the calendar month of the chosen day, shown day by day
 *   custom a from / to range the person types (the earlier behaviour, with its own choice of day / week / month bars)
 * Every date is a Manila calendar date "YYYY-MM-DD". Pure functions: no network, no storage.
 */
export type ReportScope = 'day' | 'week' | 'month' | 'custom';
export type SingleScope = Exclude<ReportScope, 'custom'>;

export interface ScopeRange {
  from: string;
  to: string;
  /** "Fri, Oct 30, 2026" / "Oct 26 - Nov 1, 2026" / "October 2026" */
  label: string;
}

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });

const weekStart = (key: string): string => addDaysToKey(key, -((keyToUtc(key).getUTCDay() + 6) % 7));
const monthStart = (key: string): string => `${key.slice(0, 7)}-01`;
const monthEnd = (key: string): string => {
  const [y, m] = key.split('-').map(Number);
  return addDaysToKey(`${new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10)}`, -1);
};

export function scopeRange(scope: SingleScope, anchor: string): ScopeRange {
  if (scope === 'day') return { from: anchor, to: anchor, label: dayFmt.format(keyToUtc(anchor)) };
  if (scope === 'week') {
    const from = weekStart(anchor);
    const to = addDaysToKey(from, 6);
    const year = keyToUtc(to).getUTCFullYear();
    return { from, to, label: `${shortFmt.format(keyToUtc(from))} - ${shortFmt.format(keyToUtc(to))}, ${year}` };
  }
  return { from: monthStart(anchor), to: monthEnd(anchor), label: monthFmt.format(keyToUtc(anchor)) };
}

/** The anchor moved one period back (-1) or forward (+1): a day, a week, or a month (the day of the month is kept, or the last day of a shorter month) */
export function shiftAnchor(scope: SingleScope, anchor: string, delta: number): string {
  if (scope === 'day') return addDaysToKey(anchor, delta);
  if (scope === 'week') return addDaysToKey(anchor, 7 * delta);
  const [y, m, d] = anchor.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Today in Manila */
export const todayKey = (now: Date = new Date()): string => manilaDateKey(now);

const emptyRow = (key: string, label: string): VolumeRow => ({ key, label, total: 0, completed: 0, cancelled: 0, noDriverFound: 0, sharedTrips: 0, grossFare: 0, averageFare: 0, completionRate: 0 });

const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

const fareOf = (b: BookingLike): number => Number((b as { actual_fare?: number | string | null }).actual_fare ?? (b as { estimated_fare?: number | string | null }).estimated_fare ?? 0) || 0;

function tally(row: VolumeRow, b: BookingLike): void {
  row.total += 1;
  if (isSharedBooking(b)) row.sharedTrips += 1;
  if (isCompletedBooking(b)) {
    row.completed += 1;
    if (isFareCollected(b)) {                       // Rule 18: only a collected (Paid) fare counts; "Passenger did not pay" is a completed trip with no fare value
      row.grossFare += fareOf(b);
      row.collectedTrips = (row.collectedTrips ?? 0) + 1;
    }
  } else if (isCancelledBooking(b)) row.cancelled += 1;
  else if (isNoDriverBooking(b)) row.noDriverFound += 1;
}

function finish(rows: VolumeRow[]): VolumeRow[] {
  rows.forEach((r) => {
    r.grossFare = Math.round(r.grossFare * 100) / 100;
    r.averageFare = (r.collectedTrips ?? 0) > 0 ? Math.round((r.grossFare / (r.collectedTrips as number)) * 100) / 100 : 0;
    r.completionRate = pct(r.completed, r.total);
  });
  return rows;
}

/**
 * The bars of ONE period: 24 hourly bars for a day, one bar per day for a week or a month. Bookings outside [from, to] are ignored, and every hour / day of the
 * period is there even when it had no booking (an empty bar is information).
 */
export function scopeSeries(bookings: BookingLike[], scope: SingleScope, from: string, to: string): VolumeRow[] {
  if (scope === 'day') {
    const rows = Array.from({ length: 24 }, (_, h) => emptyRow(`${from}T${String(h).padStart(2, '0')}`, hourLabel(h)));
    for (const b of bookings) {
      if (!b.created_at) continue;
      const when = new Date(b.created_at);
      if (manilaDateKey(when) !== from) continue;
      tally(rows[manilaHour(when)], b);
    }
    return finish(rows);
  }
  const rows: VolumeRow[] = [];
  const index = new Map<string, VolumeRow>();
  for (let key = from; key <= to; key = addDaysToKey(key, 1)) {
    const row = emptyRow(key, scope === 'week' ? new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', day: 'numeric' }).format(keyToUtc(key)) : String(Number(key.slice(8))));
    rows.push(row);
    index.set(key, row);
  }
  for (const b of bookings) {
    if (!b.created_at) continue;
    const row = index.get(manilaDateKey(new Date(b.created_at)));
    if (row) tally(row, b);
  }
  return finish(rows);
}

export interface ScopeComparison {
  current: number;
  previous: number;
  change: number;
  /** null when the earlier period had no bookings (a percentage of zero is meaningless) */
  changePct: number | null;
  direction: 'growth' | 'decline' | 'same';
  /** "the day before" / "the 7 days before" / "the 31 days before"; for a period still running, "the first 14 days of the 31 days before" */
  previousLabel: string;
  /** today is the only day of the period so far: a part of a day is not judged against a whole one (no growth or decline yet) */
  pending?: boolean;
}

/** What a page says instead of a verdict while `pending` */
export function pendingComparisonText(label: string, total: number, from: string, to: string): string {
  return `No comparison yet: ${label} has had ${total} booking${total === 1 ? '' : 's'} so far. ${from === to ? 'It is compared with the day before once it ends.' : 'It is compared with the days before once its first full day has passed.'}`;
}

/** This period's bookings against the period of the same length just before it */
export function compareWithPrevious(currentTotal: number, previousTotal: number, from: string, to: string, today?: string): ScopeComparison {
  const days = daysInclusive(from, to);
  const elapsed = elapsedDays(from, to, today);
  const change = currentTotal - previousTotal;
  const pending = !!today && today === from && today <= to;
  return {
    current: currentTotal,
    previous: previousTotal,
    change,
    changePct: previousTotal > 0 ? Math.round((change / previousTotal) * 100) : null,
    direction: pending ? 'same' : change > 0 ? 'growth' : change < 0 ? 'decline' : 'same',
    ...(pending ? { pending: true } : {}),
    previousLabel: days === 1 ? 'the day before' : elapsed < days ? `the first ${elapsed === 1 ? 'day' : `${elapsed} days`} of the ${days} days before` : `the ${days} days before`,
  };
}

const daysInclusive = (from: string, to: string): number => Math.round((keyToUtc(to).getTime() - keyToUtc(from).getTime()) / 86_400_000) + 1;

/** How many days of the period have begun (all of them for a finished period, or when today is not given) */
export function elapsedDays(from: string, to: string, today?: string): number {
  return today && today >= from && today < to ? daysInclusive(from, today) : daysInclusive(from, to);
}

/**
 * The window of the same length that ends the day before `from` (for the comparison above). For a period still running (`today` inside it), only as many of its first
 * days as the period has had so far, so an unfinished week is not called a decline for being unfinished.
 */
export function previousWindow(from: string, to: string, today?: string): { from: string; to: string } {
  const days = daysInclusive(from, to);
  const start = addDaysToKey(from, -days);
  return { from: start, to: addDaysToKey(start, elapsedDays(from, to, today) - 1) };
}

/** The choice on a report that can also show everything: one day, week or month, or all the records */
export type PeriodChoice = SingleScope | 'all';

/** The records created inside the period (Manila calendar days). Without a range ("all time") every record is returned. */
export function inPeriod<T>(items: T[], range: ScopeRange | null, createdAt: (item: T) => string | null | undefined): T[] {
  if (!range) return items;
  return items.filter((item) => {
    const iso = createdAt(item);
    if (!iso) return false;
    const key = manilaDateKey(new Date(iso));
    return key >= range.from && key <= range.to;
  });
}

const tableDayFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The rows of a booking volume TABLE for the chosen period: the hours of one day, or the dates of one week or month (in order of time). "All time" lists one row for each
 * month since the first booking, the newest first.
 */
export function volumeTableRows(bookings: BookingLike[], scope: PeriodChoice, range: ScopeRange | null, now: Date = new Date()): VolumeRow[] {
  if (scope !== 'all' && range) {
    const rows = scopeSeries(bookings, scope, range.from, range.to);
    return scope === 'day' ? rows : rows.map((r) => ({ ...r, label: tableDayFmt.format(keyToUtc(r.key)) }));
  }
  const first = bookings.reduce<string | null>((min, b) => {
    if (!b.created_at) return min;
    const key = manilaDateKey(new Date(b.created_at));
    return !min || key < min ? key : min;
  }, null);
  if (!first) return [];
  const [y, m] = manilaDateKey(now).split('-').map(Number);
  const [fy, fm] = first.split('-').map(Number);
  return volumeByPeriod(bookings, 'month', Math.max(1, (y - fy) * 12 + (m - fm) + 1), now).reverse();
}

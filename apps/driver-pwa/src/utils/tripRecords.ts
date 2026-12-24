/**
 * How the driver's trip records are read by the Trip History, Earnings and single-trip screens.
 */

export type FareRecordState = 'paid' | 'not_collected' | 'under_review' | 'waived' | 'cancelled' | 'unfinished';

export interface FareRecordFacts {
  /** The screens' trip status: 'Completed', 'Cancelled' or anything else */
  status?: string | null;
  paymentStatus?: string | null;
  /** The driver tapped Payment Received */
  paymentReceived?: boolean;
}

/**
 * How a trip's fare stands (Rule 18), read the way get_driver_earnings_summary() reads it: only a Completed and Paid trip is collected; disputed after the driver
 * received the money is under review; anything else on a completed trip is not collected. A cancelled trip records no fare.
 */
export function fareRecordState({ status, paymentStatus, paymentReceived }: FareRecordFacts): FareRecordState {
  if (status === 'Cancelled') return 'cancelled';
  if (status !== 'Completed') return 'unfinished';
  if (paymentStatus === 'Paid') return 'paid';
  if (paymentStatus === 'Waived') return 'waived';
  if (paymentStatus === 'Payment Disputed' && paymentReceived) return 'under_review';
  return 'not_collected';
}

const PAYMENT_WORDS: Record<Exclude<FareRecordState, 'cancelled'>, [string, string]> = {
  paid: ['Paid in cash', 'Binayaran nang cash'],
  not_collected: ['Not collected', 'Hindi nakolekta'],
  under_review: ['Under review', 'Sinusuri'],
  waived: ['Waived', 'Waived'],
  unfinished: ['Cash', 'Cash'],
};

/** The words for how a fare stands, the same on the trip page and in both lists */
export function paymentWords(state: Exclude<FareRecordState, 'cancelled'>, tl: boolean): string {
  return PAYMENT_WORDS[state][tl ? 1 : 0];
}

export type TripDayGroup = 'today' | 'yesterday' | 'thisWeek' | 'previous';

/** Which Trip History section a trip belongs to. The week starts on Monday, as the earnings' "This week" does. */
export function tripDayGroup(trip: Date, now: Date): TripDayGroup {
  const dayStart = (date: Date, daysBack = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysBack).getTime();
  const day = dayStart(trip);
  if (day === dayStart(now)) return 'today';
  if (day === dayStart(now, 1)) return 'yesterday';
  return day >= dayStart(now, (now.getDay() + 6) % 7) ? 'thisWeek' : 'previous';
}

/** The chip on a trip whose passenger the driver already rated */
export function ratedLabel(stars: number, tl: boolean): string {
  const word = tl ? 'Na-rate' : 'Rated';
  return stars > 0 ? `${word} ${stars}` : word;
}

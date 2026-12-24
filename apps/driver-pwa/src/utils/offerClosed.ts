/**
 * A booking request that leaves the screen without the driver's answer is said so (checklist D3.8: "expired, cancelled or reassigned requests
 * are removed from the screen with a notice"). The offer read (get_my_pending_offer, get_my_shared_request) answers nothing once a request is
 * closed and gives no reason, so only two cases can honestly be told apart: the time on the card ran out, or it was taken back while time was
 * still left (the passenger cancelled, or the booking went to another driver).
 */
export type OfferClosedReason = 'expired' | 'withdrawn';

/** `secondsLeft` is what the card's countdown showed when the request left the screen. */
export const offerClosedReason = (secondsLeft: number): OfferClosedReason => (secondsLeft <= 1 ? 'expired' : 'withdrawn');

export const offerClosedText = (reason: OfferClosedReason, language: 'tl' | 'en'): string => {
  if (reason === 'expired') {
    return language === 'tl' ? 'Tapos na ang oras para sagutin ang request na ito.' : 'The time to answer this request has ended.';
  }
  return language === 'tl'
    ? 'Hindi na available ang request na ito. Kinansela ito o naibigay na sa ibang drayber.'
    : 'This request is no longer available. It was cancelled or given to another driver.';
};

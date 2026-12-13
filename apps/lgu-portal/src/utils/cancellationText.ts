import { localizeCancellationReason } from '@sakay/shared';

/** Why a booking was cancelled, as the LGU reads it: the driver's no-show marker is put into words; empty when no reason was recorded. */
export const cancellationText = (raw: string | null | undefined): string =>
  raw?.trim() === 'PASSENGER_NO_SHOW' ? 'Passenger did not show up at the pickup' : localizeCancellationReason(raw, 'en');

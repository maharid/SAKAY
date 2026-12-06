import { useCallback, useRef, useState } from 'react';

import { fetchSharedMatchState, type SharedMatchView } from '../utils/sharedMatch';
import type { RpcCapableClient } from '../utils/restrictionUtils';
import { usePoller } from './usePoller';

/**
 * How often a passenger's screen asks the database where the pairing of the booking stands (nothing is kept on the phone: the database is the only truth). The pace
 * follows what is going on: faster only while a driver is being asked to take the second passenger (his window is 20 s), slower while a match is simply under way.
 * A change the screen already knows about (its booking row changed) asks at once through refresh().
 */
const POLL_PROPOSED_MS = 3000;
const POLL_SEARCHING_MS = 4000;
const POLL_WATCHING_MS = 8000;
const POLL_MATCHED_MS = 10_000;

export interface SharedMatchOptions {
  /** This booking is still looking for its driver (the second passenger's search): a proposal can appear any moment, so it asks a little faster */
  searching?: boolean;
}

export interface LiveSharedMatch {
  view: SharedMatchView | null;
  /** Asks the database now (a realtime change of the booking, a button the person pressed). Coalesced with a read in progress. */
  refresh: () => void;
}

/**
 * Follows the ride-sharing state of ONE booking (Rules 14.2.1, 6.5): whether matching is still open, whether a driver is being asked to take a second passenger, and
 * - once a match is confirmed by the driver's Accept - the limited facts about the other passenger. The first passenger is never asked to answer anything: they agreed
 * to share when they booked Shared. `active` turns it on while the booking is searching, assigned, at the pickup or under way. The answer is the database's; this hook
 * adds no rule.
 */
export function useSharedMatch(client: RpcCapableClient, bookingId: string | null | undefined, active: boolean, options: SharedMatchOptions = {}): LiveSharedMatch {
  const searchingRef = useRef(Boolean(options.searching));
  searchingRef.current = Boolean(options.searching);
  const [latest, setLatest] = useState<{ bookingId: string; view: SharedMatchView } | null>(null);
  const idRef = useRef<string | null | undefined>(bookingId);
  idRef.current = bookingId;
  const clientRef = useRef(client);
  clientRef.current = client;
  const viewRef = useRef<SharedMatchView | null>(null);

  const read = useCallback(async (): Promise<void> => {
    const id = idRef.current;
    if (!id) return;
    const view = await fetchSharedMatchState(clientRef.current, id);
    if (!view || idRef.current !== id) return;             // a failed read changes nothing: the last answer stays on the screen
    viewRef.current = view;
    setLatest({ bookingId: id, view });
  }, []);

  const pace = useCallback((): number => {
    const v = viewRef.current;
    if (v?.state === 'proposed') return POLL_PROPOSED_MS;
    if (v?.state === 'matched') return POLL_MATCHED_MS;
    return searchingRef.current ? POLL_SEARCHING_MS : POLL_WATCHING_MS;
  }, []);

  const poke = usePoller(read, { enabled: Boolean(bookingId) && active, resetKey: bookingId ?? null, intervalMs: pace });
  const current = active && bookingId && latest?.bookingId === bookingId ? latest : null;
  return { view: current ? current.view : null, refresh: poke };
}

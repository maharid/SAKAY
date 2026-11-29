/**
 * The Shared Trip reminder ("another passenger request may come while you drive; pull over before you answer") is shown ONCE per Shared Trip: right after the driver
 * accepted its first booking, before he sets off for the pickup. Once he acknowledges it, this browser remembers it for that booking, so a refresh, a trip back to
 * the screen or the second passenger joining never shows it again. It is a per-phone convenience: nothing in the database depends on it.
 */
const KEY_PREFIX = 'sakay.driver.sharedReminderSeen.';
/** Old acknowledgements are dropped once there are more than this many (a booking id is a few dozen bytes; this keeps the storage small for ever) */
const KEEP = 20;

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const storage = (): StorageLike | null => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

/** Whether the reminder should be shown now: the screen was opened by accepting the first booking of a Shared Trip, and it was not acknowledged for that booking */
export function shouldShowSharedReminder(bookingId: string, openedByAccept: boolean, store: StorageLike | null = storage()): boolean {
  if (!bookingId || !openedByAccept) return false;
  try {
    return store?.getItem(KEY_PREFIX + bookingId) !== '1';
  } catch {
    return true; // blocked storage: show it (it is dismissible), never hide a safety reminder by accident
  }
}

/** Remembers that the driver acknowledged the reminder for this booking (and forgets the oldest acknowledgements beyond KEEP) */
export function markSharedReminderSeen(bookingId: string, store: StorageLike | null = storage()): void {
  if (!bookingId || !store) return;
  try {
    store.setItem(KEY_PREFIX + bookingId, '1');
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(KEY_PREFIX)) keys.push(k);
    }
    // the order of localStorage keys is not guaranteed: drop arbitrary old ones only when there are clearly too many
    for (const k of keys.filter((k) => k !== KEY_PREFIX + bookingId).slice(0, Math.max(0, keys.length - KEEP))) store.removeItem(k);
  } catch {
    /* private window or full storage: the reminder may simply show again next time */
  }
}

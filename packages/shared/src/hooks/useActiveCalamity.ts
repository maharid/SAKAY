import { useEffect, useState } from 'react';
import type { RpcCapableClient } from '../utils/restrictionUtils';
import { fetchActiveCalamity } from '../utils/tripSafety';
import type { ActiveCalamity } from '../utils/tripSafety';
import { startPoller } from '../utils/poller';

/**
 * The calamity the LGU Administrator declared (Rules 15.4, 29.6), for a banner while it lasts. The database answers; the poll is slow (a calamity is declared by a person, not by a
 * second), stops with the screen, and waits while the page is hidden (a phone in a pocket asked once a minute for nothing; now it asks once, the moment the page is
 * seen again). A failed call reads as "no calamity" until the next poll (the banner is a convenience; the announcement itself is in the notices).
 */
export function useActiveCalamity(client: RpcCapableClient, intervalMs = 60_000): ActiveCalamity {
  const [calamity, setCalamity] = useState<ActiveCalamity>({ active: false });

  useEffect(() => {
    let alive = true;
    // one read at a time, none while the page is hidden, one at once when it is visible again (utils/poller)
    const poller = startPoller(async () => {
      const c = await fetchActiveCalamity(client);
      if (alive) setCalamity(c);
    }, { intervalMs });
    return () => {
      alive = false;
      poller.stop();
    };
  }, [client, intervalMs]);

  return calamity;
}

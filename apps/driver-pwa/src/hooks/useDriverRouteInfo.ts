import { useCallback, useState } from 'react';

import type { DriverRouteInfo } from '../utils/routeInfo';

/** A trip screen's side of the map's route: what the map last reported, and its "Try again". */
export const useDriverRouteInfo = () => {
  const [info, setInfo] = useState<DriverRouteInfo | null>(null);
  const [retry, setRetry] = useState(0);
  const [retrying, setRetrying] = useState(false);

  const onRouteInfo = useCallback((next: DriverRouteInfo) => {
    setInfo(next);
    setRetrying(false);
  }, []);

  const tryAgain = useCallback(() => {
    setRetrying(true);
    setRetry((n) => n + 1);
  }, []);

  return { info, retry, retrying, onRouteInfo, tryAgain };
};

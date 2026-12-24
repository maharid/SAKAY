/**
 * What the map knows about the road to the next stop. The driver is shown the travel time of the SAME road route that is drawn; when no routing
 * server answers, the figures are an estimate worked out from the straight line, said so, and the driver can ask again.
 */
export type RouteStop = 'pickup' | 'destination';

export interface DriverRouteInfo {
  stop: RouteStop;
  durationMin: number;
  distanceKm: number;
  /** No routing server answered: these figures are an estimate, not a road route */
  estimated: boolean;
}

export const aboutMinutesText = (info: DriverRouteInfo, language: 'tl' | 'en'): string => {
  const tl = language === 'tl';
  const where = info.stop === 'pickup' ? (tl ? 'sa pickup' : 'to the pickup') : (tl ? 'sa destinasyon' : 'to the destination');
  const estimate = info.estimated ? (tl ? ' (tantiya)' : ' (estimate)') : '';
  return tl ? `Mga ${info.durationMin} min papunta ${where}${estimate}` : `About ${info.durationMin} min ${where}${estimate}`;
};

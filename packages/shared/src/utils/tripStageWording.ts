/**
 * What the trip screens call the stage a trip is at. Arriving is not finishing: a trip is completed only when the database says so (the driver tapped Payment
 * Received, or the trip was closed), so "Trip completed" belongs to that status alone, on the passenger's screen and on the driver's.
 */
export type WordingLanguage = 'en' | 'tl' | string;

/** The passenger's status pill once the tricycle is at the destination, and once the trip has ended. */
export function passengerEndTitle(status: 'Arrived at Destination' | 'Completed', language: WordingLanguage, endedEarly = false): string {
  const tl = language === 'tl';
  if (status === 'Completed') return tl ? 'Nakumpleto na ang Biyahe!' : 'Trip Completed!';
  // a trip ended early reaches the same database status, but it has not arrived anywhere near the destination
  if (endedEarly) return tl ? 'Maagang tinapos ang biyahe' : 'Trip ended early';
  return tl ? 'Nasa destinasyon na' : 'Arrived at the destination';
}

/** The title over the driver's trip card. */
export function driverStageTitle(status: string | null | undefined, language: WordingLanguage, endedEarly = false): string {
  const tl = language === 'tl';
  switch (status) {
    case 'Accepted':
    case 'Driver Assigned':
    case 'In Transit':
      return tl ? 'Papunta sa pickup' : 'Driving to pickup';
    case 'Arrived at Pickup':
    case 'Driver Arrived':
      return tl ? 'Nasa pickup na' : 'Arrived at pickup';
    case 'Trip Ongoing':
      return tl ? 'Nasa biyahe' : 'Trip in progress';
    case 'Arrived at Destination':
      if (endedEarly) return tl ? 'Maagang tinapos ang biyahe' : 'Trip ended early';
      return tl ? 'Nasa destinasyon na' : 'Arrived at destination';
    case 'Completed':
      return tl ? 'Tapos na ang biyahe' : 'Trip completed';
    case 'Cancelled':
      return tl ? 'Nakansela ang biyahe' : 'Trip cancelled';
    default:
      return tl ? 'Aktibong biyahe' : 'Active trip';
  }
}

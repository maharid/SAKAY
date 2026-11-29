import React from 'react';
import { Box } from '@mui/material';

import { TripDetailsPanel, buildTripDetails, type TripDetailsView } from '@sakay/shared';
import type { SharedTrip } from '../../utils/sharedTripPlan';

interface SharedPassengerSectionsProps {
  /** The pairing as the database has it (useSharedTrip) */
  trip: SharedTrip;
  /** The booking this screen works */
  bookingId: string;
  language: string;
  /** The details the screen itself already built for ITS booking (they carry the final fare once it is locked); the other passenger's are built here from the pairing */
  currentView?: TripDetailsView | null;
}

/**
 * On a Shared Trip the two passengers each get their own section of the trip details: name, pickup, destination, ride, fare and stage. Each section opens and closes on
 * its own, so one passenger's details can be read with the other's closed. The passenger this screen works starts open, the other closed.
 */
export const SharedPassengerSections: React.FC<SharedPassengerSectionsProps> = ({ trip, bookingId, language, currentView }) => {
  const tl = language === 'tl';
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
      {trip.legs.map((leg) => {
        const here = leg.bookingId === bookingId;
        const view =
          here && currentView
            ? currentView
            : buildTripDetails({
                role: 'driver',
                status: leg.status,
                pickupAddress: leg.pickupAddress,
                dropoffAddress: leg.dropoffAddress,
                isSharedTrip: true,
                sharedPaired: true,
                passengerCount: leg.passengerCount,
                estimatedFare: leg.estimatedFare,
                counterpartName: leg.passengerName,
              });
        const heading = `${tl ? 'Pasahero' : 'Passenger'} ${leg.number}${leg.passengerName ? ` · ${leg.passengerName}` : ''}`;
        return <TripDetailsPanel key={leg.bookingId} view={view} language={language} title={heading} defaultExpanded={here} />;
      })}
    </Box>
  );
};

export default SharedPassengerSections;

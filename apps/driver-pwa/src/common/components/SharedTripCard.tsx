import React, { useState } from 'react';
import { Box, ButtonBase, Collapse, Typography, useMediaQuery } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { useNavigate } from 'react-router-dom';

import { TYPOGRAPHY_TOKENS, calculateDistanceKm, formatDistance } from '@sakay/shared';
import { legOfStop, stopCounter, type SharedLeg, type SharedStop, type SharedTrip } from '../../utils/sharedTripPlan';

interface SharedTripCardProps {
  /** The pairing as the database has it (useSharedTrip) */
  trip: SharedTrip;
  /** The booking this screen works */
  bookingId: string;
  language: string;
  /** Where the vehicle is now: the distance to the current stop is told from it */
  driver?: { lat: number; lng: number } | null;
}

const INK = '#0F172A';
const MUTED = '#475569';
const ORANGE = '#FF6600';
const GREEN = '#1E8E3E';
const RAIL_PENDING = '#CBD5E1';

/** The card stays open or closed as the driver left it while he goes from one leg's screen to the other (a per-viewer convenience: nothing depends on it) */
const OPEN_KEY = 'sakay.driver.sharedTripCardOpen';
const readOpen = (): boolean => {
  try {
    return window.sessionStorage.getItem(OPEN_KEY) !== 'closed';
  } catch {
    return true;
  }
};
const writeOpen = (open: boolean): void => {
  try {
    window.sessionStorage.setItem(OPEN_KEY, open ? 'open' : 'closed');
  } catch {
    /* private window or blocked storage: the card simply starts open every time */
  }
};

const pulse = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(255, 102, 0, 0.45); }
  70% { box-shadow: 0 0 0 7px rgba(255, 102, 0, 0); }
  100% { box-shadow: 0 0 0 0 rgba(255, 102, 0, 0); }
`;

const personName = (name: string, number: 1 | 2, tl: boolean): string => name.trim() || `${tl ? 'Pasahero' : 'Passenger'} ${number}`;

const stopTitle = (stop: SharedStop, tl: boolean): string => {
  const name = personName(stop.passengerName, stop.legNumber, tl);
  return stop.kind === 'pickup' ? (tl ? `Sunduin si ${name}` : `Pick up ${name}`) : tl ? `Ihatid si ${name}` : `Drop off ${name}`;
};

/** The short word at the end of a step's title row */
const stopLabel = (stop: SharedStop, tl: boolean): string | null => {
  if (stop.state === 'completed') return tl ? 'Tapos na' : 'Done';
  if (stop.state === 'skipped') return tl ? 'Kinansela' : 'Cancelled';
  if (stop.state === 'current') return stop.progress === 'at_stop' ? (tl ? 'Nandito na' : 'Arrived') : tl ? 'Papunta' : 'On the way';
  return null;
};

/** What the current stop is doing, in a sentence */
const stopStatus = (stop: SharedStop, tl: boolean): string => {
  if (stop.kind === 'pickup') {
    return stop.progress === 'at_stop' ? (tl ? 'Nasa pickup na' : 'At the pickup point') : tl ? 'Papunta sa pickup' : 'Heading to the pickup point';
  }
  return stop.progress === 'at_stop' ? (tl ? 'Nasa destinasyon na' : 'At the destination') : tl ? 'Papunta sa destinasyon' : 'Heading to the destination';
};

/** A leg that can still be worked: its screen can be opened */
const isActiveLeg = (leg: SharedLeg): boolean => leg.phase !== 'done' && leg.phase !== 'cancelled';

/** The circle on the rail: the number of the stop, a check once it is behind, a dash if it will not be driven */
const RailDot: React.FC<{ stop: SharedStop; reduceMotion: boolean }> = ({ stop, reduceMotion }) => {
  const base = { width: 24, height: 24, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' as const };
  const number = (
    <Typography component="span" sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 700, color: 'inherit', lineHeight: 1 }}>
      {stop.position}
    </Typography>
  );
  if (stop.state === 'completed') {
    return (
      <Box aria-hidden sx={{ ...base, backgroundColor: GREEN, color: '#FFFFFF' }}>
        <CheckRoundedIcon sx={{ fontSize: 16 }} />
      </Box>
    );
  }
  if (stop.state === 'current') {
    return (
      <Box aria-hidden sx={{ ...base, backgroundColor: ORANGE, color: '#FFFFFF', animation: reduceMotion ? 'none' : `${pulse} 1.8s ease-out infinite` }}>
        {number}
      </Box>
    );
  }
  if (stop.state === 'skipped') {
    return (
      <Box aria-hidden sx={{ ...base, backgroundColor: '#F1F5F9', border: `2px dashed ${RAIL_PENDING}`, color: '#64748B' }}>
        <RemoveRoundedIcon sx={{ fontSize: 14 }} />
      </Box>
    );
  }
  return (
    <Box aria-hidden sx={{ ...base, backgroundColor: '#FFFFFF', border: `2px solid ${RAIL_PENDING}`, color: MUTED }}>
      {number}
    </Box>
  );
};

const StatePill: React.FC<{ stop: SharedStop; label: string }> = ({ stop, label }) => {
  const look =
    stop.state === 'completed'
      ? { bg: '#E6F4EA', color: '#166534' }
      : stop.state === 'current'
      ? { bg: ORANGE, color: '#FFFFFF' }
      : { bg: '#F1F5F9', color: MUTED };
  return (
    <Typography component="span" sx={{ flexShrink: 0, px: 1, py: 0.25, borderRadius: '999px', backgroundColor: look.bg, color: look.color, fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 700, lineHeight: 1.3, whiteSpace: 'nowrap' }}>
      {label}
    </Typography>
  );
};

interface StepProps {
  trip: SharedTrip;
  stop: SharedStop;
  last: boolean;
  /** the stop after this one has been reached, so the line between them is drawn as travelled */
  travelled: boolean;
  bookingId: string;
  tl: boolean;
  driver?: { lat: number; lng: number } | null;
  reduceMotion: boolean;
  onOpenLeg: (leg: SharedLeg) => void;
}

/** One step of the timeline. The current step opens into a summary of where the driver is and what he is doing; tapping its title closes the summary to one line. */
const Step: React.FC<StepProps> = ({ trip, stop, last, travelled, bookingId, tl, driver, reduceMotion, onOpenLeg }) => {
  const leg = legOfStop(trip, stop);
  const here = leg.bookingId === bookingId;
  // The summary of the current step starts open when the step belongs to the OTHER passenger (it holds the button that opens that passenger's trip) and closed when
  // it is this screen's own passenger (whose action is on this screen already): the card stays short, and a tap on the step opens or closes it either way
  const [summaryOpen, setSummaryOpen] = useState(!here);
  const current = stop.state === 'current';
  const title = stopTitle(stop, tl);
  const label = stopLabel(stop, tl);
  const distanceKm =
    current && driver && stop.lat !== null && stop.lng !== null && (stop.lat !== 0 || stop.lng !== 0) ? calculateDistanceKm(driver.lat, driver.lng, stop.lat, stop.lng) : null;
  // a step of the OTHER passenger can be opened from here (the same switch the leg chips used to give)
  const opensLeg = !here && isActiveLeg(leg) && !current && stop.state === 'upcoming';

  const head = (
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, width: '100%', minWidth: 0 }}>
      <Typography
        sx={{
          fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile,
          fontWeight: current ? 800 : 700,
          color: stop.state === 'completed' || stop.state === 'skipped' ? MUTED : INK,
          textDecoration: stop.state === 'skipped' ? 'line-through' : 'none',
          lineHeight: 1.35,
          textAlign: 'left',
          overflowWrap: 'anywhere',
          minWidth: 0,
        }}
      >
        {title}
      </Typography>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
        {label && <StatePill stop={stop} label={label} />}
        {current && (
          <ExpandMoreRoundedIcon aria-hidden sx={{ fontSize: 20, color: MUTED, transform: summaryOpen ? 'rotate(180deg)' : 'none', transition: reduceMotion ? 'none' : 'transform 0.2s ease' }} />
        )}
      </Box>
    </Box>
  );

  return (
    <Box
      component="li"
      data-stop={stop.token}
      data-stop-state={stop.state}
      aria-current={current ? 'step' : undefined}
      sx={{ display: 'flex', alignItems: 'stretch', gap: 1.25, listStyle: 'none' }}
    >
      {/* the rail: the dot, and the line down to the next step (solid once travelled, dashed while it is still ahead) */}
      <Box aria-hidden sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 24, flexShrink: 0 }}>
        <RailDot stop={stop} reduceMotion={reduceMotion} />
        {!last && <Box sx={{ flex: 1, minHeight: 14, mt: 0.25, mb: 0.25, width: 0, borderLeft: travelled ? `2px solid ${GREEN}` : `2px dashed ${RAIL_PENDING}` }} />}
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, pb: last ? 0 : 1.25 }}>
        {current ? (
          <ButtonBase
            onClick={() => setSummaryOpen((o) => !o)}
            aria-expanded={summaryOpen}
            aria-label={`${title}. ${summaryOpen ? (tl ? 'Itago ang buod' : 'Hide the summary') : tl ? 'Ipakita ang buod' : 'Show the summary'}`}
            sx={{ width: '100%', minHeight: 24, borderRadius: '8px', textAlign: 'left', '&.Mui-focusVisible': { outline: `3px solid ${ORANGE}`, outlineOffset: 2 } }}
          >
            {head}
          </ButtonBase>
        ) : opensLeg ? (
          <ButtonBase
            onClick={() => onOpenLeg(leg)}
            aria-label={tl ? `${title}. Buksan ang biyahe ni ${personName(leg.passengerName, leg.number, tl)}` : `${title}. Open ${personName(leg.passengerName, leg.number, tl)}'s trip`}
            sx={{ width: '100%', minHeight: 24, borderRadius: '8px', textAlign: 'left', '&.Mui-focusVisible': { outline: `3px solid ${ORANGE}`, outlineOffset: 2 } }}
          >
            {head}
          </ButtonBase>
        ) : (
          head
        )}

        {/* the address: one line for the steps still to come and for the current step while its summary is closed (a step that is behind needs none: it keeps the card short) */}
        {(!current || !summaryOpen) && stop.state !== 'completed' && stop.address && (
          <Typography noWrap title={stop.address} sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, color: MUTED, lineHeight: 1.4 }}>
            {stop.address}
          </Typography>
        )}

        {current && (
          <Collapse in={summaryOpen} timeout={reduceMotion ? 0 : 'auto'} unmountOnExit>
            <Box sx={{ mt: 0.75, p: '10px 12px', borderRadius: '12px', backgroundColor: '#FFF7ED', border: '1px solid #FFEDD5', display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 800, color: '#9A3412', lineHeight: 1.35 }}>
                {stopStatus(stop, tl)}
                {distanceKm !== null && ` · ${formatDistance(distanceKm)} ${tl ? 'ang layo' : 'away'}`}
              </Typography>
              {stop.address && (
                <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, color: INK, fontWeight: 500, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{stop.address}</Typography>
              )}
              {!here && isActiveLeg(leg) && (
                <ButtonBase
                  onClick={() => onOpenLeg(leg)}
                  sx={{ alignSelf: 'flex-start', mt: 0.5, px: 1.5, minHeight: 36, borderRadius: '10px', backgroundColor: ORANGE, color: '#FFFFFF', fontWeight: 700, fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, '&:hover': { backgroundColor: '#E65C00' }, '&.Mui-focusVisible': { outline: `3px solid ${INK}`, outlineOffset: 2 } }}
                >
                  {tl ? `Buksan si ${personName(leg.passengerName, leg.number, tl)}` : `Open ${personName(leg.passengerName, leg.number, tl)}'s trip`}
                </ButtonBase>
              )}
            </Box>
          </Collapse>
        )}
      </Box>
    </Box>
  );
};

/**
 * The Shared Trip as a timeline of its stops, in the order the database planned them, each as done, current or still to come, joined by a line that is solid as far as
 * the vehicle has got. The current step opens into a summary (what the driver is doing, how far the stop is, its address); the whole card closes to one line that
 * names the current stop. It reads the trip from the database (useSharedTrip), so it changes when a passenger boards or is dropped off, with nothing to tap. It replaces
 * the two "Passenger 1 / Passenger 2" chips: a step of the other passenger opens that passenger's trip screen.
 */
export const SharedTripCard: React.FC<SharedTripCardProps> = ({ trip, bookingId, language, driver }) => {
  const tl = language === 'tl';
  const navigate = useNavigate();
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [open, setOpenState] = useState<boolean>(readOpen);
  const setOpen = (next: boolean) => {
    setOpenState(next);
    writeOpen(next);
  };

  const counter = stopCounter(trip);
  const current = trip.currentIndex >= 0 ? trip.stops[trip.currentIndex] : null;
  const heading = counter
    ? tl
      ? `Shared na biyahe · Hintuan ${counter.index} ng ${counter.total}`
      : `Shared trip · Stop ${counter.index} of ${counter.total}`
    : tl
    ? 'Shared na biyahe · Tapos na ang mga hintuan'
    : 'Shared trip · All stops done';
  const openLeg = (leg: SharedLeg) => navigate(leg.route, { replace: true, state: { bookingId: leg.bookingId } });

  return (
    <Box component="section" aria-label={tl ? 'Mga hintuan ng shared trip' : 'The stops of this shared trip'} sx={{ borderRadius: '16px', border: '1px solid #E2E8F0', backgroundColor: '#FFFFFF', overflow: 'hidden', flexShrink: 0 }}>
      <ButtonBase
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={`${heading}. ${open ? (tl ? 'Itago ang mga hintuan' : 'Hide the stops') : tl ? 'Ipakita ang mga hintuan' : 'Show the stops'}`}
        sx={{ width: '100%', minHeight: 48, px: 1.5, py: 1, display: 'flex', alignItems: 'center', gap: 1.25, textAlign: 'left', '&.Mui-focusVisible': { outline: `3px solid ${ORANGE}`, outlineOffset: -3 } }}
      >
        <Box aria-hidden sx={{ width: 32, height: 32, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1E6', color: '#C2410C' }}>
          <GroupsOutlinedIcon sx={{ fontSize: 20 }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          {/* closed, the card is ONE milestone: "NEXT STOP" (or "AT THE STOP") and what to do where, e.g. "Drop off Beah · Calapan Public Market" */}
          <Typography sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.caption, fontWeight: 800, color: '#9A3412', letterSpacing: '0.03em', textTransform: 'uppercase', lineHeight: 1.3 }}>
            {!open && current
              ? current.progress === 'at_stop'
                ? tl ? `Nasa hintuan · ${counter?.index ?? ''} ng ${counter?.total ?? ''}` : `At the stop · ${counter?.index ?? ''} of ${counter?.total ?? ''}`
                : tl ? `Susunod na hintuan · ${counter?.index ?? ''} ng ${counter?.total ?? ''}` : `Next stop · ${counter?.index ?? ''} of ${counter?.total ?? ''}`
              : heading}
          </Typography>
          {!open && current && (
            <Typography noWrap title={current.address || undefined} sx={{ fontSize: TYPOGRAPHY_TOKENS.fontSize.bodyMobile, color: MUTED, lineHeight: 1.35 }}>
              <Box component="span" sx={{ fontWeight: 800, color: INK }}>{stopTitle(current, tl)}</Box>
              {current.address ? ` · ${current.address}` : ''}
            </Typography>
          )}
        </Box>
        <ExpandMoreRoundedIcon aria-hidden sx={{ fontSize: 24, color: MUTED, flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: reduceMotion ? 'none' : 'transform 0.2s ease' }} />
      </ButtonBase>

      <Collapse in={open} timeout={reduceMotion ? 0 : 'auto'}>
        <Box component="ol" sx={{ m: 0, p: 0, px: 1.5, pt: 0.5, pb: 1.5, display: 'flex', flexDirection: 'column' }}>
          {trip.stops.map((stop, i) => (
            <Step
              key={stop.token}
              trip={trip}
              stop={stop}
              last={i === trip.stops.length - 1}
              travelled={stop.state === 'completed' && trip.stops[i + 1]?.state !== 'upcoming'}
              bookingId={bookingId}
              tl={tl}
              driver={driver}
              reduceMotion={reduceMotion}
              onOpenLeg={openLeg}
            />
          ))}
        </Box>
      </Collapse>
    </Box>
  );
};

export default SharedTripCard;

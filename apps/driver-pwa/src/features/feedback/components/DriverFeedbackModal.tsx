import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Button,
  IconButton,
  Rating as MuiRating,
  Chip,
  TextField,
  Avatar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import StarIcon from '@mui/icons-material/Star';

import { supabase } from '../../../services/supabaseClient';
import { useLanguage } from '../../../utils/LanguageContext';
import { formatShortBookingId, extendTapArea } from '@sakay/shared';

interface DriverFeedbackModalProps {
  open: boolean;
  onClose: () => void;
  booking?: {
    booking_id?: string;
    id?: string;
    passenger_name?: string;
    passengerName?: string;
    passenger_id?: string;
    driver_id?: string;
  } | null;
  onSubmitted?: () => void;
}

const STORAGE_KEY = 'sakay_driver_passenger_ratings';

export const DriverFeedbackModal: React.FC<DriverFeedbackModalProps> = ({
  open,
  onClose,
  booking,
  onSubmitted,
}) => {
  const { language } = useLanguage();
  const bookingId = booking?.booking_id || booking?.id || '';
  const passengerName = booking?.passenger_name || booking?.passengerName || 'Passenger';

  // Rule 23.1: no pre-selected score - the driver chooses the stars (a default 5 would count as a rating that nobody gave)
  const [stars, setStars] = useState<number | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [alreadyRated, setAlreadyRated] = useState(false);
  const [thankYouOpen, setThankYouOpen] = useState(false);
  const [thankYouProgress, setThankYouProgress] = useState(100);

  const availableTags =
    language === 'tl'
      ? ['Magalang na Pasahero', 'Handa ang Sukli / Bayad', 'Nasa Sakayan sa Oras', 'Ligtas sa Biyahe', 'Maingat sa Tricycle']
      : ['Courteous Passenger', 'Exact Payment Ready', 'On Time at Pickup', 'Safe Rider', 'Respectful of Vehicle'];

  // Handle Thank You Auto-Close
  useEffect(() => {
    if (thankYouOpen) {
      setThankYouProgress(100);
      const timerAnim = setTimeout(() => {
        setThankYouProgress(0);
      }, 50);

      const timerClose = setTimeout(() => {
        setThankYouOpen(false);
        onClose();
      }, 4000);

      return () => {
        clearTimeout(timerAnim);
        clearTimeout(timerClose);
      };
    }
  }, [thankYouOpen, onClose]);

  // Check if booking already rated
  useEffect(() => {
    if (!open || !bookingId) return;

    // Check localStorage cache first
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      const found = list.find((r: any) => r.bookingId === bookingId);
      if (found) {
        setAlreadyRated(true);
        setStars(found.stars || null);
        setSelectedTags(found.tags || []);
        setComment(found.comment || '');
        return;
      }
    } catch {}

    // Check DB
    const checkDb = async () => {
      try {
        const { data } = await supabase
          .from('rating')
          .select('stars, tags, comment')
          .eq('booking_id', bookingId)
          .eq('rater_role', 'Driver')
          .maybeSingle();

        if (data) {
          setAlreadyRated(true);
          setStars(data.stars);
          setSelectedTags(data.tags || []);
          setComment(data.comment || '');
        } else {
          setAlreadyRated(false);
        }
      } catch (err) {
        console.warn('[DriverFeedbackModal] DB check error:', err);
      }
    };
    checkDb();
  }, [open, bookingId]);

  const handleToggleTag = (tag: string) => {
    if (alreadyRated) return;
    if (selectedTags.includes(tag)) {
      setSelectedTags(selectedTags.filter((t) => t !== tag));
    } else {
      setSelectedTags([...selectedTags, tag]);
    }
  };

  const handleSubmit = async () => {
    if (alreadyRated || !stars) return;
    setSubmitting(true);
    setSaveFailed(false);

    const record = {
      bookingId,
      passengerName,
      stars,
      tags: selectedTags,
      comment: comment.trim(),
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    };

    try {
      let driverId: string = booking?.driver_id || localStorage.getItem('sakay_driver_id') || '';
      let passengerId: string = booking?.passenger_id || '';
      // Trip History and the trip page hand over only the booking: who took part is read from the booking itself
      if (bookingId && (!driverId || !passengerId)) {
        const { data: trip, error: tripError } = await supabase.from('booking').select('driver_id, passenger_id').eq('booking_id', bookingId).maybeSingle();
        if (tripError) throw tripError;
        driverId = trip?.driver_id || driverId;
        passengerId = trip?.passenger_id || passengerId;
      }
      // a rating that cannot be sent is not thanked for either
      if (!bookingId || !driverId || !passengerId) throw new Error('the trip has no driver or passenger on record');
      // One rating per trip per rater: saving again is ignored (the database has the rule), never a second row
      const { error: ratingError } = await supabase.from('rating').upsert(
        [
          {
            booking_id: bookingId,
            rater_id: driverId,
            ratee_id: passengerId,
            rater_role: 'Driver',
            stars,
            tags: selectedTags,
            comment: comment.trim(),
            // the time is the server's (a rating's time is stamped by the database)
          },
        ],
        { onConflict: 'booking_id,rater_role', ignoreDuplicates: true }
      );
      // A rating the database refused is not shown as saved: the trip stays open to rate again
      if (ratingError) throw ratingError;
    } catch (err) {
      console.warn('[DriverFeedbackModal] rating was not saved:', err);
      setSaveFailed(true);
      setSubmitting(false);
      return;
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...list]));
    } catch {}

    setSubmitting(false);
    setAlreadyRated(true);
    setThankYouOpen(true);
    if (onSubmitted) onSubmitted();
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={onClose}
        fullWidth
        maxWidth="xs"
        slotProps={{ paper: { sx: { borderRadius: '24px' } } }}
      >
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2.5, pt: 2.5, pb: 1 }}>
          <Typography sx={{ fontSize: '17px', fontWeight: 700, fontFamily: 'Poppins, sans-serif', color: '#0F172A' }}>
            {language === 'tl' ? 'I-rate ang Pasahero' : 'Rate Passenger'}
          </Typography>
          <IconButton aria-label={language === "tl" ? "Isara" : "Close"} onClick={onClose} size="small" sx={extendTapArea(7)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, px: 2.5, py: 0 }}>
          {/* Passenger Identity Card */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              borderRadius: '16px',
              backgroundColor: '#F8FAFC',
              border: '1px solid #E2E8F0',
              textAlign: 'center',
            }}
          >
            {/* The passenger's avatar is the same SAKAY orange everywhere in the Driver app (the active trip, the trip details). Green belongs to the
                success state of this dialog (the confirmation tick, the submit button), not to a person. */}
            <Avatar
              sx={{
                width: 54,
                height: 54,
                backgroundColor: '#FF6600',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '20px',
                margin: '0 auto 8px auto',
              }}
            >
              {passengerName.charAt(0)}
            </Avatar>
            <Typography sx={{ fontSize: '16px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif' }}>
              {passengerName}
            </Typography>
            <Typography sx={{ fontSize: '12px', color: '#64748B', fontFamily: 'Poppins, sans-serif' }}>
              Booking: {formatShortBookingId(bookingId)}
            </Typography>

            {/* Star Rating Picker */}
            <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.5 }}>
              <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#475569', fontFamily: 'Poppins, sans-serif' }}>
                {language === 'tl' ? 'Kamusta ang naging pasahero?' : 'How was your passenger?'}
              </Typography>
              <MuiRating
                value={stars}
                readOnly={alreadyRated}
                onChange={(_, val) => !alreadyRated && setStars(val)}
                size="large"
                sx={{ color: '#FF6600', fontSize: '34px' }}
              />
            </Box>
          </Paper>

          {/* Tag Selection */}
          <Box>
            <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#0F172A', mb: 1, fontFamily: 'Poppins, sans-serif' }}>
              {language === 'tl' ? 'Mga Positibong Katangian' : 'Passenger Compliments'}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {availableTags.map((tag) => {
                const isSelected = selectedTags.includes(tag);
                return (
                  <Chip
                    key={tag}
                    label={tag}
                    clickable={!alreadyRated}
                    onClick={() => handleToggleTag(tag)}
                    sx={{
                      fontSize: '12px',
                      fontWeight: isSelected ? 700 : 500,
                      backgroundColor: isSelected ? '#FFF8F0' : '#F1F5F9',
                      color: isSelected ? '#FF6600' : '#475569',
                      border: isSelected ? '1px solid #FF6600' : '1px solid transparent',
                      fontFamily: 'Poppins, sans-serif',
                    }}
                  />
                );
              })}
            </Box>
          </Box>

          {/* Comment / Remarks */}
          <Box>
            <TextField
              fullWidth
              multiline
              rows={2}
              disabled={alreadyRated}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              label={language === 'tl' ? 'Karagdagang Komento (Opsyonal)' : 'Additional Comments (Optional)'}
              placeholder={language === 'tl' ? 'Isulat ang iyong komento...' : 'Write your comment...'}
              slotProps={{
                input: {
                  sx: {
                    borderRadius: '14px',
                    backgroundColor: '#FFFFFF',
                    '& fieldset': { borderColor: '#E2E8F0' },
                    '&:hover fieldset': { borderColor: '#CBD5E1' },
                    '&.Mui-focused fieldset': { borderColor: '#FF6600' },
                  },
                },
              }}
            />
          </Box>

          {saveFailed && (
            <Typography role="alert" sx={{ mt: 1.5, fontSize: '12.5px', fontWeight: 600, fontFamily: 'Poppins, sans-serif', color: '#B91C1C' }}>
              {language === 'tl' ? 'Hindi naisave ang rating. Pakisubukang muli.' : 'Your rating could not be saved. Please try again.'}
            </Typography>
          )}
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2.5, pt: 1.5 }}>
          {alreadyRated ? (
            <Button
              fullWidth
              variant="outlined"
              onClick={onClose}
              sx={{
                borderRadius: '14px',
                height: '46px',
                borderColor: '#10B981',
                color: '#10B981',
                fontWeight: 700,
                textTransform: 'none',
                fontFamily: 'Poppins, sans-serif',
              }}
            >
              ✓ {language === 'tl' ? 'Na-rate na ang Pasahero' : 'Passenger Already Rated'}
            </Button>
          ) : (
            <Button
              fullWidth
              variant="contained"
              disabled={submitting || !stars}
              onClick={handleSubmit}
              sx={{
                borderRadius: '14px',
                height: '46px',
                backgroundColor: '#FF6600',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '14px',
                textTransform: 'none',
                fontFamily: 'Poppins, sans-serif',
                boxShadow: 'none',
                '&:hover': { backgroundColor: '#E05000' },
              }}
            >
              {submitting
                ? language === 'tl'
                  ? 'Ipinapadala...'
                  : 'Submitting...'
                : language === 'tl'
                ? 'Ipadala ang Rating'
                : 'Submit Rating'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Thank You Popup Dialog with Progress Bar and Auto-close */}
      <Dialog
        open={thankYouOpen}
        onClose={() => {
          setThankYouOpen(false);
          onClose();
        }}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: {
            sx: {
              borderRadius: '24px',
              p: 2.5,
              textAlign: 'center',
              position: 'relative',
              overflow: 'hidden',
            },
          },
        }}
      >
        <IconButton
          aria-label={language === "tl" ? "Isara" : "Close"}
          size="small"
          onClick={() => {
            setThankYouOpen(false);
            onClose();
          }}
          sx={{ ...extendTapArea(7), position: 'absolute', top: 12, right: 12, color: '#64748B' }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>

        <DialogContent sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5, pt: 2, pb: 2 }}>
          <CheckCircleIcon sx={{ fontSize: 56, color: '#10B981' }} />
          <Typography sx={{ fontSize: '18px', fontWeight: 700, color: '#0F172A', fontFamily: 'Poppins, sans-serif' }}>
            {language === 'tl' ? 'Salamat sa Rating!' : 'Thank You for Rating!'}
          </Typography>
          <Typography sx={{ fontSize: '13px', color: '#64748B', fontFamily: 'Poppins, sans-serif', lineHeight: 1.5 }}>
            {language === 'tl'
              ? 'Nai-record na ang iyong feedback para sa pasahero. Nakatutulong ito sa pagpapanatili ng magandang serbisyo ng SAKAY.'
              : 'Your feedback for the passenger has been recorded. This helps maintain SAKAY community quality.'}
          </Typography>
        </DialogContent>

        {/* Animated Progress Timer Bar at Bottom of Thank You Dialog */}
        <Box
          sx={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            height: '4px',
            width: `${thankYouProgress}%`,
            backgroundColor: '#10B981',
            transition: thankYouOpen ? 'width 4000ms linear' : 'none',
          }}
        />
      </Dialog>
    </>
  );
};

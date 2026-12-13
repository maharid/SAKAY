import React, { useState, useEffect } from 'react';
import { Box, Typography, TableBody, TableCell, TableRow, Rating, Button, Alert, CircularProgress } from '@mui/material';

import { FilterToolbar, FilterOption } from '../components/admin/FilterToolbar';
import { MacConfirmDialog } from '../components/admin/MacConfirmDialog';
import { CellStack, DataTableCard, DataTableMessageRow, FlagTag } from '../components/common/DataTable';
import { StatStrip } from '../components/common/StatStrip';
import { fetchPassengerFeedback, excludeRating, PassengerFeedbackItem } from '../services/adminApiService';
import { FONT } from '../styles/density';
import { PAGE_TEXT, rowActionSx } from '../styles/pageTheme';

/**
 * ============================================================================
 * PASSENGER FEEDBACK & RATINGS PAGE (PassengerFeedbackPage.tsx)
 * ============================================================================
 * Checklist Scope:
 *   ● Review Passenger Feedback
 *     ○ View ratings
 *     ○ View passenger feedback
 *     ○ Review complaints
 * ============================================================================
 */
export const PassengerFeedbackPage: React.FC = () => {
  const [feedbackList, setFeedbackList] = useState<PassengerFeedbackItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState('All');
  const [driverFilter, setDriverFilter] = useState('All');
  const [tagFilter, setTagFilter] = useState('All');
  // Rule 23.5: the LGU Administrator excludes a malicious or retaliatory rating from the Average Rating, with a reason (kept in the audit log)
  const [excludeTarget, setExcludeTarget] = useState<PassengerFeedbackItem | null>(null);
  const [actionNote, setActionNote] = useState<{ severity: 'success' | 'error'; text: string } | null>(null);

  const loadFeedback = async (quiet = false) => {
    // after an exclusion the list is replaced in place, without going blank
    if (!quiet) setIsLoading(true);
    try {
      const data = await fetchPassengerFeedback();
      setFeedbackList(data);
    } catch (err) {
      console.error('[PassengerFeedbackPage] Error loading feedback:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFeedback();
  }, []);

  const filteredFeedback = feedbackList.filter((item) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      item.passengerName.toLowerCase().includes(q) ||
      item.driverName.toLowerCase().includes(q) ||
      item.todaName.toLowerCase().includes(q) ||
      item.comment.toLowerCase().includes(q) ||
      item.tags.some((tag) => tag.toLowerCase().includes(q));

    let matchesRating = true;
    if (ratingFilter === '5') matchesRating = item.ratingValue === 5;
    if (ratingFilter === '4') matchesRating = item.ratingValue === 4;
    if (ratingFilter === '3') matchesRating = item.ratingValue === 3;
    if (ratingFilter === 'Complaints') matchesRating = item.ratingValue <= 2 || item.isComplaint;

    const matchesDriver = driverFilter === 'All' || item.driverId === driverFilter;
    const matchesTag = tagFilter === 'All' || item.tags.includes(tagFilter);

    return matchesSearch && matchesRating && matchesDriver && matchesTag;
  });

  // Rule 23.1: the mean of the ratings that count (excluded ones leave the sum and the count); no ratings = Not Yet Rated, never a default score.
  // With a driver chosen, the totals are that driver's, so an exclusion shows what it did to their Average Rating.
  const inScope = driverFilter === 'All' ? feedbackList : feedbackList.filter((f) => f.driverId === driverFilter);
  const driverName = driverFilter === 'All' ? null : inScope[0]?.driverName ?? null;
  const counted = inScope.filter((f) => !f.isExcluded);
  const totalReviews = counted.length;
  const avgRating = totalReviews > 0 ? (counted.reduce((sum, f) => sum + f.ratingValue, 0) / totalReviews).toFixed(2) : null;
  const complaintsCount = counted.filter((f) => f.ratingValue <= 2 || f.isComplaint).length;
  const fiveStarCount = counted.filter((f) => f.ratingValue === 5).length;

  const confirmExclude = async (reason?: string) => {
    const target = excludeTarget;
    setExcludeTarget(null);
    if (!target) return;
    const problem = await excludeRating(target.ratingId, !target.isExcluded, reason || '');
    if (problem) {
      setActionNote({ severity: 'error', text: problem });
      return;
    }
    // the driver's Average Rating as it now stands (the same ratings the database counts)
    const after = feedbackList.filter((f) => f.driverId === target.driverId && !(f.ratingId === target.ratingId ? !target.isExcluded : f.isExcluded));
    const average = after.length > 0 ? `${(after.reduce((sum, f) => sum + f.ratingValue, 0) / after.length).toFixed(2)} from ${after.length} ${after.length === 1 ? 'rating' : 'ratings'}` : 'Not yet rated';
    setActionNote({ severity: 'success', text: `${target.isExcluded ? 'The rating counts again.' : 'The rating was excluded and the reason was recorded in the audit log.'} ${target.driverName}'s average rating is now ${average}.` });
    await loadFeedback(true);
  };

  const ratingOptions: FilterOption[] = [
    { label: 'All Ratings', value: 'All' },
    { label: '5 Stars (Excellent)', value: '5' },
    { label: '4 Stars (Good)', value: '4' },
    { label: '3 Stars (Average)', value: '3' },
    { label: 'Complaints (2 stars or lower)', value: 'Complaints' },
  ];

  const driverOptions: FilterOption[] = [
    { label: 'All Drivers', value: 'All' },
    ...Array.from(new Map(feedbackList.filter((f) => f.driverName !== 'Driver account removed').map((f) => [f.driverId, f.driverName])))
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label })),
  ];

  const tagOptions: FilterOption[] = [
    { label: 'All Tags', value: 'All' },
    ...Array.from(new Set(feedbackList.flatMap((f) => f.tags))).sort().map((t) => ({ label: t, value: t })),
  ];

  const showCount = (n: number) => (isLoading ? <CircularProgress size={24} aria-label="Loading" sx={{ color: 'var(--sakay-orange)' }} /> : n);

  return (
    <Box sx={{ maxWidth: 1600, margin: '0 auto', pb: 4.8 }}>
      {/* 1. The ratings at a glance */}
      <StatStrip
        label="Rating totals"
        stats={[
          {
            key: 'average',
            label: driverName ? `Average rating: ${driverName}` : 'Average rating',
            value: isLoading ? <CircularProgress size={24} aria-label="Loading" sx={{ color: 'var(--sakay-orange)' }} /> : avgRating === null ? 'Not yet rated' : `${avgRating} / 5`,
            note: `From ${totalReviews} ${totalReviews === 1 ? 'rating' : 'ratings'}`,
          },
          { key: 'fiveStar', label: '5-star ratings', value: showCount(fiveStarCount), tone: 'success', note: 'Excellent driver reviews' },
          { key: 'complaints', label: 'Complaints', value: showCount(complaintsCount), tone: complaintsCount > 0 ? 'danger' : 'neutral', note: 'Rated 2 stars or lower' },
          { key: 'total', label: 'All feedback', value: showCount(totalReviews), note: 'Ratings that count' },
        ]}
      />

      {/* 2. Search and filters */}
      <FilterToolbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search comment, passenger, driver, TODA"
        selectFilters={[
          {
            id: 'rating',
            label: 'Star Rating',
            value: ratingFilter,
            options: ratingOptions,
            onChange: setRatingFilter,
          },
          {
            id: 'driver',
            label: 'Driver',
            value: driverFilter,
            options: driverOptions,
            onChange: setDriverFilter,
          },
          {
            id: 'tag',
            label: 'Tag',
            value: tagFilter,
            options: tagOptions,
            onChange: setTagFilter,
          },
        ]}
        onResetFilters={() => {
          setSearchQuery('');
          setRatingFilter('All');
          setDriverFilter('All');
          setTagFilter('All');
        }}
      />

      {actionNote && <Alert severity={actionNote.severity} onClose={() => setActionNote(null)} sx={{ mb: 1.6, borderRadius: '10px' }}>{actionNote.text}</Alert>}

      {/* 3. The feedback */}
      <DataTableCard
        label="Passenger feedback"
        minWidth={860}
        columns={[
          { label: 'Passenger' },
          { label: 'Driver and TODA' },
          { label: 'Rating' },
          { label: 'Comment' },
          { label: 'Action', align: 'right' },
        ]}
      >
        <TableBody>
          {isLoading ? (
            <DataTableMessageRow colSpan={5} kind="loading" loadingText="Loading passenger feedback..." />
          ) : filteredFeedback.length > 0 ? (
            filteredFeedback.map((item) => (
              <TableRow key={item.id}>
                <TableCell>
                  <CellStack primary={item.passengerName} secondary={item.createdAt} />
                </TableCell>
                <TableCell>
                  <CellStack primary={item.driverName} secondary={item.todaName || undefined} />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Rating value={item.ratingValue} readOnly size="small" />
                    <Typography sx={{ fontSize: FONT.body, fontWeight: 700, color: PAGE_TEXT.primary }}>{item.ratingValue}.0</Typography>
                  </Box>
                </TableCell>
                <TableCell>
                  {item.comment ? (
                    <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.primary, overflowWrap: 'anywhere' }}>"{item.comment}"</Typography>
                  ) : (
                    <Typography sx={{ fontSize: FONT.body, color: PAGE_TEXT.secondary }}>No written comment</Typography>
                  )}
                  {(item.tags.length > 0 || item.isComplaint || item.isExcluded) && (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '4px 6px', mt: '4px' }}>
                      {item.tags.map((tag) => <FlagTag key={tag} label={tag} tone="neutral" />)}
                      {item.isComplaint && <FlagTag label="Complaint for LGU review" tone="danger" />}
                      {item.isExcluded && <FlagTag label="Excluded from the Average Rating" tone="warning" />}
                    </Box>
                  )}
                </TableCell>
                <TableCell align="right">
                  <Button
                    aria-label={`${item.isExcluded ? 'Count again' : 'Exclude'} the rating of ${item.passengerName}`}
                    onClick={() => setExcludeTarget(item)}
                    sx={rowActionSx('neutral')}
                  >
                    {item.isExcluded ? 'Count again' : 'Exclude'}
                  </Button>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <DataTableMessageRow
              colSpan={5}
              kind={feedbackList.length > 0 ? 'noResults' : 'empty'}
              title={feedbackList.length > 0 ? 'No feedback matches' : 'No passenger feedback yet'}
              hint={
                feedbackList.length > 0
                  ? 'Nothing matches your search or filter. Try clearing them.'
                  : 'Ratings and comments appear here after passengers review their rides.'
              }
              onRefresh={() => void loadFeedback()}
            />
          )}
        </TableBody>
      </DataTableCard>

      <MacConfirmDialog
        open={Boolean(excludeTarget)}
        onClose={() => setExcludeTarget(null)}
        title={excludeTarget?.isExcluded ? 'Count this rating again' : 'Exclude this rating'}
        message={excludeTarget?.isExcluded
          ? 'The rating will count in the Average Rating again.'
          : 'Only a rating that was submitted maliciously or in retaliation, found so after an investigation, is excluded. It leaves both the total and the count of the Average Rating.'}
        confirmLabel={excludeTarget?.isExcluded ? 'Count again' : 'Exclude rating'}
        confirmVariant="danger"
        requireReason
        minReasonLength={10}
        reasonPlaceholder="What the investigation found (at least 10 characters)"
        onConfirm={(reason) => void confirmExclude(reason)}
      />
    </Box>
  );
};


import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Button,
  Divider,
} from '@mui/material';
import LocalTaxiIcon from '@mui/icons-material/LocalTaxi';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import NotificationsOutlinedIcon from '@mui/icons-material/NotificationsOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';

import PageHeader from '../../../common/components/PageHeader';
import { fetchDriverNotifications } from '../../../services/driverApiService';
import { useLanguage } from '../../../utils/LanguageContext';
import { AnnouncementEventIcon, LoadErrorState, PersonListSkeleton, activateWithKeyboard, formatNotificationTime, localizeSystemNotification, noticeActions, notificationCategory } from '@sakay/shared';
import type { NoticeAction } from '@sakay/shared';

export interface NotificationItem {
  id: string;
  titleTl: string;
  titleEn: string;
  bodyTl: string;
  bodyEn: string;
  createdAt?: string;
  isRead?: boolean;
  category?: 'trips' | 'advisories' | 'all';
  /** Who published an announcement: a TODA, or the LGU when it belongs to no TODA */
  issuer?: 'TODA' | 'LGU';
  /** What an announcement is about (announcement.event_type): its icon follows it */
  eventType?: string;
  /** The kind of system notice (the strike notices take the driver to his strikes and the way to appeal them) */
  notificationType?: string;
  /** The record the notice is about (notification.subject_id): a strike, a booking */
  subjectId?: string;
}

/** Who a notice is from: the TODA or LGU administrator for an announcement or a reminder they sent, SAKAY for everything the system wrote */
function senderOf(item: NotificationItem): string {
  if (!item.notificationType) return item.issuer === 'LGU' ? 'LGU Administrator' : 'TODA Administrator';
  if (item.notificationType === 'TODA_REMINDER') return 'TODA Administrator';
  if (item.notificationType === 'LGU_RENEWAL_REMINDER') return 'LGU Administrator';
  return 'SAKAY';
}

/** How long ago the notice was sent, in the selected language (the same words as before, now shared with the other apps) */
export function getRelativeTime(createdAt: string | undefined, language: 'tl' | 'en' = 'tl'): string {
  return formatNotificationTime(createdAt, language);
}

export const DriverNotifications: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const isTagalog = language === 'tl';

  const [fetchedNotifs, setFetchedNotifs] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [activeFilter, setActiveFilter] = useState<'all' | 'trips' | 'advisories'>('all');

  const [localReadIds, setLocalReadIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('sakay_driver_read_notifications');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('sakay_driver_read_notifications', JSON.stringify(localReadIds));
    } catch (e) {
      console.warn('Failed to persist driver read notifications:', e);
    }
  }, [localReadIds]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFailed(false);
    fetchDriverNotifications()
      .then((data) => {
        if (!alive) return;
        {
          const mapped: NotificationItem[] = (data || []).map((d: any) => {
            const tl = localizeSystemNotification(d.title, d.message, 'tl', d.notificationType);
            const en = localizeSystemNotification(d.title, d.message, 'en', d.notificationType);
            return {
              id: d.id,
              titleTl: tl.title,
              titleEn: en.title,
              bodyTl: tl.message,
              bodyEn: en.message,
              createdAt: d.sentAt || undefined,
              isRead: d.read === true,
              notificationType: d.notificationType,
              subjectId: d.subjectId,
              eventType: d.eventType,
              issuer: d.issuer,
              category: notificationCategory(d.notificationType),
            };
          });
          setFetchedNotifs(mapped);
        }
      })
      .catch(() => {
        // Nothing to show is shown as nothing (no made-up notifications); a request that FAILED says so, with Try again
        if (!alive) return;
        setFetchedNotifs([]);
        setFailed(true);
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const [selectedNotif, setSelectedNotif] = useState<NotificationItem | null>(null);

  const mergedNotifications = fetchedNotifs.map((n) => ({
    ...n,
    isRead: n.isRead || localReadIds.includes(n.id),
  }));

  const handleMarkAsRead = (id: string) => {
    if (!localReadIds.includes(id)) {
      setLocalReadIds((prev) => [...prev, id]);
    }
  };

  const handleMarkAllAsRead = () => {
    const allIds = fetchedNotifs.map((n) => n.id);
    setLocalReadIds(Array.from(new Set([...localReadIds, ...allIds])));
  };

  const handleNotificationClick = (item: NotificationItem) => {
    handleMarkAsRead(item.id);
    setSelectedNotif(item);
  };

  const unreadCount = mergedNotifications.filter((n) => !n.isRead).length;

  // An action opens the page of the record the notice is about (only pages the Driver app has; a notice with none shows no button): the notice is read, then the page opens
  const actionsOf = (item: NotificationItem): NoticeAction[] => noticeActions('driver', { type: item.notificationType || (item as any).type, subjectId: item.subjectId });
  const runAction = (item: NotificationItem, action: NoticeAction) => {
    handleMarkAsRead(item.id);
    navigate(action.to);
  };
  const renderActionButtons = (item: NotificationItem) => {
    const list = actionsOf(item);
    if (list.length === 0) return null;
    return list.map((a, i) => (
      <Button
        key={a.key}
        fullWidth
        variant={i === 0 ? 'contained' : 'outlined'}
        disableElevation
        onClick={() => runAction(item, a)}
        sx={{
          width: '100%',
          textTransform: 'none',
          fontWeight: 700,
          fontFamily: 'Poppins, sans-serif',
          fontSize: '14px',
          minHeight: 46,
          height: 46,
          borderRadius: '12px',
          ...(i === 0
            ? { backgroundColor: '#FF6600', color: '#FFFFFF', '&:hover': { backgroundColor: '#E65C00' } }
            : { borderColor: '#FF6600', color: '#C2410C', '&:hover': { backgroundColor: '#FFF7ED', borderColor: '#E65C00' } }),
        }}
      >
        {isTagalog ? a.tl : a.en}
      </Button>
    ));
  };

  const filters = [
    { key: 'all', labelTl: 'Lahat', labelEn: 'All' },
    { key: 'trips', labelTl: 'Mga Biyahe', labelEn: 'Trips' },
    { key: 'advisories', labelTl: 'Mga Paalala', labelEn: 'Advisories' },
  ];

  const filteredNotifications = mergedNotifications.filter((item) => {
    if (activeFilter === 'all') return true;
    return item.category === activeFilter;
  });

  const getCategoryIcon = (category?: string, eventType?: string) => {
    if (eventType) return <AnnouncementEventIcon type={eventType} sx={{ color: '#FF6600' }} />;
    switch (category) {
      case 'trips':
        return <LocalTaxiIcon sx={{ color: '#FF6600', fontSize: 20 }} />;
      case 'advisories':
        return <CampaignOutlinedIcon sx={{ color: '#FF6600', fontSize: 20 }} />;
      default:
        return <NotificationsOutlinedIcon sx={{ color: '#FF6600', fontSize: 20 }} />;
    }
  };

  if (selectedNotif) {
    const time = getRelativeTime(selectedNotif.createdAt, language);

    // The notice always shows in the language that is selected; there is no separate translate step.
    const displayTitle = isTagalog ? selectedNotif.titleTl : selectedNotif.titleEn;
    const displayBody = isTagalog ? selectedNotif.bodyTl : selectedNotif.bodyEn;

    return (
      <Box
        sx={{
          width: '100%',
          height: '100%',
          backgroundColor: '#FFFFFF',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <PageHeader
          title={isTagalog ? 'Detalye ng Abiso' : 'Notice Details'}
          onBack={() => setSelectedNotif(null)}
        />

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 2, pt: 2.5, pb: 2 }}>
          {/* Header info */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1.5, mb: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  backgroundColor: '#FFF2E9',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {getCategoryIcon(selectedNotif.category, selectedNotif.eventType)}
              </Box>
              <Box>
                <Typography sx={{ fontSize: '13px', fontWeight: 700, color: '#FF6600' }}>
                  {senderOf(selectedNotif)}
                </Typography>
                <Typography sx={{ fontSize: '12px', color: '#64748B' }}>
                  {time}
                </Typography>
              </Box>
            </Box>
          </Box>

          <Typography
            sx={{
              fontSize: '18px',
              fontWeight: 700,
              color: '#0F172A',
              lineHeight: 1.3,
              mb: 2,
            }}
          >
            {displayTitle}
          </Typography>

          <Divider sx={{ mb: 2.5, borderColor: '#F1F5F9' }} />

          <Typography
            sx={{
              fontSize: '14px',
              color: '#334155',
              lineHeight: 1.6,
              whiteSpace: 'pre-line',
            }}
          >
            {displayBody}
          </Typography>
        </Box>

        {/* Action buttons span full width of container and stack vertically */}
        {actionsOf(selectedNotif).length > 0 && (
          <Box
            sx={{
              p: 2.5,
              pt: 2,
              borderTop: '1px solid #F1F5F9',
              backgroundColor: '#FFFFFF',
              flexShrink: 0,
              pb: 'calc(var(--safe-area-bottom) + 16px)',
              display: 'flex',
              flexDirection: 'column',
              gap: 1.25,
            }}
          >
            {renderActionButtons(selectedNotif)}
          </Box>
        )}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        width: '100%',
        height: '100%',
        backgroundColor: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <PageHeader
        title={isTagalog ? 'Mga Notification' : 'Notifications'}
        onBack={() => navigate('/driver/home')}
      />

      <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', '& > *': { flexShrink: 0 }, pb: 'var(--safe-area-bottom)' }}>
        {/* Filter Pills */}
        <Box
          className="hide-scrollbar"
          sx={{
            display: 'flex',
            gap: 1,
            px: 2,
            py: 1,
            overflowX: 'auto',
            borderBottom: '1px solid #F8FAFC',
          }}
        >
          {filters.map((f) => {
            const isSelected = activeFilter === f.key;
            return (
              <Box
                key={f.key}
                role="button"
                tabIndex={0}
                onKeyDown={activateWithKeyboard}
                aria-pressed={activeFilter === f.key}
                onClick={() => setActiveFilter(f.key as any)}
                sx={{
                  px: 1.75,
                  py: 0.25,
                  borderRadius: '999px',
                  fontSize: '13px',
                  fontWeight: isSelected ? 700 : 500,
                  backgroundColor: isSelected ? '#FF6600' : '#F1F5F9',
                  color: isSelected ? '#FFFFFF' : '#64748B',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  transition: 'all 0.18s ease',
                  height: '36px',
                  display: 'flex',
                  alignItems: 'center',
                  '&:hover': {
                    backgroundColor: isSelected ? '#E65C00' : '#E2E8F0',
                  },
                }}
              >
                {isTagalog ? f.labelTl : f.labelEn}
              </Box>
            );
          })}
        </Box>

        {/* Unread Section Header */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2,
            pt: 1.25,
            pb: 0.75,
          }}
        >
          <Typography
            sx={{
              fontSize: '14px',
              fontWeight: 500,
              color: '#64748B',
            }}
          >
            {isTagalog
              ? `Hindi pa nababasa (${unreadCount})`
              : `Unread (${unreadCount})`}
          </Typography>

          {unreadCount > 0 && (
            <Button
              size="small"
              onClick={handleMarkAllAsRead}
              sx={{
                fontSize: '13px',
                fontWeight: 700,
                color: '#FF6600',
                textTransform: 'none',
                p: '6px 8px',
                minHeight: 40,
                maxWidth: '60%',
                textAlign: 'right',
                borderRadius: '8px',
                lineHeight: 1.25,
                '&:hover': { backgroundColor: '#FFF7ED' },
              }}
            >
              {isTagalog ? 'Markahan lahat bilang nabasa' : 'Mark all as read'}
            </Button>
          )}
        </Box>

        {/* Notification List Rows */}
        {loading ? (
          <Box sx={{ px: 2, py: 1 }}>
            <PersonListSkeleton label={isTagalog ? 'Kinukuha ang mga notification' : 'Loading notifications'} count={5} />
          </Box>
        ) : failed ? (
          <LoadErrorState
            language={isTagalog ? 'tl' : 'en'}
            message={isTagalog ? 'Hindi ma-load ang mga notification ngayon.' : 'Your notifications could not be loaded right now.'}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        ) : filteredNotifications.length === 0 ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <Typography sx={{ fontSize: '13px', color: '#64748B' }}>
              {isTagalog
                ? 'Walang notification sa kategoryang ito'
                : 'No notifications in this category'}
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            {filteredNotifications.map((item, index) => {
              const title = isTagalog ? item.titleTl : item.titleEn;
              const body = isTagalog ? item.bodyTl : item.bodyEn;
              const time = getRelativeTime(item.createdAt, language);

              return (
                <React.Fragment key={item.id}>
                  {index > 0 && <Divider sx={{ borderColor: '#F1F5F9' }} />}
                  <Box
                    role="button"
                    tabIndex={0}
                    onKeyDown={activateWithKeyboard}
                    onClick={() => handleNotificationClick(item)}
                    sx={{
                      height: '88px',
                      minHeight: '88px',
                      maxHeight: '88px',
                      boxSizing: 'border-box',
                      overflow: 'hidden',
                      py: 1.5,
                      px: 2,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      backgroundColor: '#FFFFFF',
                      cursor: 'pointer',
                      transition: 'background-color 0.15s ease',
                      '&:hover': {
                        backgroundColor: '#F8FAFC',
                      },
                    }}
                  >
                    {/* Category Icon Circle with Red Badge Overlay */}
                    <Box sx={{ position: 'relative', flexShrink: 0 }}>
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          backgroundColor: '#FFF2E9',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {getCategoryIcon(item.category, item.eventType)}
                      </Box>
                      {!item.isRead && (
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: '#FF3B30',
                            border: '1.5px solid #FFFFFF',
                            position: 'absolute',
                            top: 0,
                            right: 0,
                          }}
                        />
                      )}
                    </Box>

                    {/* Content area: Title, Short Description, Timestamp */}
                    <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', height: '100%', overflow: 'hidden' }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, minWidth: 0, mb: 0.25 }}>
                        <Typography
                          sx={{
                            fontSize: '14px',
                            fontWeight: item.isRead ? 600 : 700,
                            color: '#0F172A',
                            fontFamily: 'Poppins, sans-serif',
                            lineHeight: 1.25,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          {title}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: '12px',
                            fontWeight: 400,
                            color: '#64748B',
                            fontFamily: 'Poppins, sans-serif',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {time}
                        </Typography>
                      </Box>

                      <Typography
                        sx={{
                          fontSize: '13px',
                          fontWeight: 400,
                          color: '#64748B',
                          fontFamily: 'Poppins, sans-serif',
                          lineHeight: 1.35,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {body}
                      </Typography>
                    </Box>

                    <ChevronRightIcon sx={{ color: '#94A3B8', fontSize: 20, flexShrink: 0 }} />
                  </Box>
                </React.Fragment>
              );
            })}
          </Box>
        )}
      </Box>
    </Box>
  );
};

export default DriverNotifications;

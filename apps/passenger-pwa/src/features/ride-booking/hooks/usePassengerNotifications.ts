import { useEffect, useState } from "react";
import { localizeSystemNotification, notificationCategory, selectImportantNotifications, startPoller } from "@sakay/shared";

import { supabase } from "../../../services/supabaseClient";
import type { NotificationItem } from "../components/Dashboard/NotificationsDialog";

/**
 * What the passenger's notification list shows (the bell on the Dashboard and on New Trip): the announcements and the notices the database wrote for this passenger,
 * with the read marks kept on this phone. One place, so every screen that has the bell lists the same things (New Trip used to open an empty list).
 */
export function usePassengerNotifications() {
  // Notifications State & Handlers with localStorage persistence
  // Only what the database holds for this passenger (the announcements and the notices written for them): there is no made-up welcome notice
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  // Whether each source has answered once (or failed): until both have, the notification list shows placeholders instead of "no notifications"; if a source failed
  // and there is nothing to show, it says so with Try again
  const [announcementsState, setAnnouncementsState] = useState<"loading" | "ready" | "failed">("loading");
  const [noticesState, setNoticesState] = useState<"loading" | "ready" | "failed">("loading");
  const [noticesAttempt, setNoticesAttempt] = useState(0);

  // the two sources arrive separately and are listed together, newest first
  const byNewest = (a: NotificationItem, b: NotificationItem) => (Date.parse(b.createdAt || "") || 0) - (Date.parse(a.createdAt || "") || 0);

  useEffect(() => {
    setAnnouncementsState("loading");
    // an announcement is for everybody or for passengers (not the ones meant for drivers or TODA administrators), only a published one, and only a city-wide one:
    // a TODA's notices are for that TODA's members, and a passenger belongs to no TODA (the database applies the same rule)
    void supabase
      .from("announcement")
      .select("*")
      .or("target_audience.is.null,target_audience.in.(All,Passenger)")
      .is("toda_id", null)
      .neq("is_published", false)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (error || !data) {
          setAnnouncementsState("failed");
          return;
        }
        setAnnouncementsState("ready");
        const rawRead = localStorage.getItem("sakay_read_notifications");
        let readIds: string[] = [];
        try {
          if (rawRead) readIds = JSON.parse(rawRead);
        } catch {}
        // an announcement is written by an administrator: it is shown as written (one list, repeats of the same text listed once)
        const fetched: NotificationItem[] = selectImportantNotifications(
          data as any[],
          (a) => ({ title: a.title, message: a.message || a.content || "", sentAt: a.created_at })
        ).map((a: any) => ({
          id: a.announcement_id || a.id,
          titleTl: a.title,
          titleEn: a.title,
          bodyTl: a.message || a.content || "",
          bodyEn: a.message || a.content || "",
          createdAt: a.created_at,
          isRead: readIds.includes(a.announcement_id || a.id),
          category: "advisories",
          // what the announcement is about: its icon follows it
          eventType: a.event_type,
        }));
        // the notices of the other source stay; only the announcements are replaced
        setNotifications((prev) => [...prev.filter((p) => p.id.startsWith("db:")), ...fetched].sort(byNewest));
      }, () => setAnnouncementsState("failed"));
  }, [noticesAttempt]);

  // The notices (Abiso) the database wrote for this passenger: the report outcomes, the strikes, the trip notices (row security returns only their own)
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase
        .from("notification")
        .select("notification_id, title, message, notification_type, subject_id, sent_at")
        .order("sent_at", { ascending: false })
        .limit(30);
      if (!alive) return;
      if (error || !data) {
        setNoticesState((prev) => (prev === "ready" ? prev : "failed"));          // a refresh that fails keeps the list already shown
        return;
      }
      setNoticesState("ready");
      let readIds: string[] = [];
      try {
        readIds = JSON.parse(localStorage.getItem("sakay_read_notifications") || "[]");
      } catch {}
      // The database writes some notices with both languages in one text ("Tagalog (English)"): each language gets its own text, so the passenger
      // reads the selected one only (the same helper the Driver app uses).
      // Only what is worth the passenger's attention (a live-trip prompt that has passed, a thank-you note and a repeated write are left out; nothing is deleted)
      const important = selectImportantNotifications(
        data as { notification_id: string; title: string; message: string; notification_type: string; subject_id?: string | null; sent_at: string }[],
        (n) => ({ type: n.notification_type, title: n.title, message: n.message, sentAt: n.sent_at })
      );
      const items: NotificationItem[] = important.map((n: { notification_id: string; title: string; message: string; notification_type: string; subject_id?: string | null; sent_at: string }) => {
        const tl = localizeSystemNotification(n.title, n.message, "tl", n.notification_type);
        const en = localizeSystemNotification(n.title, n.message, "en", n.notification_type);
        return {
          id: "db:" + n.notification_id,
          titleTl: tl.title,
          titleEn: en.title,
          bodyTl: tl.message,
          bodyEn: en.message,
          createdAt: n.sent_at,
          isRead: readIds.includes("db:" + n.notification_id),
          category: notificationCategory(n.notification_type),
          // what the notice is about: the actions below it open the page of that record
          type: n.notification_type,
          subjectId: n.subject_id ?? undefined,
        };
      });
      // the announcements stay; only the notices of this source are replaced
      setNotifications((prev) => [...prev.filter((p) => !p.id.startsWith("db:")), ...items].sort(byNewest));
    };
    // one read at a time, none while the page is hidden, one at once when it is seen again (@sakay/shared startPoller)
    const poller = startPoller(load, { intervalMs: 60000 });
    return () => {
      alive = false;
      poller.stop();
    };
  }, [noticesAttempt]);

  const handleMarkAsRead = (id: string) => {
    setNotifications((prev) => {
      const updated = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
      const readIds = updated.filter((n) => n.isRead).map((n) => n.id);
      localStorage.setItem("sakay_read_notifications", JSON.stringify(readIds));
      return updated;
    });
  };

  const handleMarkAllAsRead = () => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, isRead: true }));
      const readIds = updated.map((n) => n.id);
      localStorage.setItem("sakay_read_notifications", JSON.stringify(readIds));
      return updated;
    });
  };

  const hasUnread = notifications.some((n) => !n.isRead);
  const retry = () => {
    setAnnouncementsState("loading");
    setNoticesState("loading");
    setNoticesAttempt((n) => n + 1);
  };

  return {
    notifications,
    loading: announcementsState === "loading" || noticesState === "loading",
    failed: notifications.length === 0 && (announcementsState === "failed" || noticesState === "failed"),
    retry,
    markAsRead: handleMarkAsRead,
    markAllAsRead: handleMarkAllAsRead,
    hasUnread,
  };
}

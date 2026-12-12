"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { ApiClientError, notificationsApi } from "@/lib/api";
import type { BackendNotification } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";

const POLL_INTERVAL_MS = 30_000;

function formatNotificationDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function NotificationBell() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [items, setItems] = useState<BackendNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadNotifications = useCallback(async (isMountedCheck?: () => boolean) => {
    setIsFetching(true);
    try {
      const data = await notificationsApi.list();
      if (isMountedCheck && !isMountedCheck()) return;
      setItems(Array.isArray(data) ? data : []);
      setErrorMessage(null);
    } catch (err: unknown) {
      if (isMountedCheck && !isMountedCheck()) return;
      const msg =
        err instanceof ApiClientError && err.message
          ? err.message
          : "Notifications could not be loaded.";
      setErrorMessage(msg);
    } finally {
      if (!isMountedCheck || isMountedCheck()) {
        setIsFetching(false);
      }
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const checkMounted = () => isMounted;

    if (isAuthLoading || !user) {
      const clearTimer = setTimeout(() => {
        if (isMounted) {
          setItems([]);
          setErrorMessage(null);
        }
      }, 0);
      return () => {
        isMounted = false;
        clearTimeout(clearTimer);
      };
    }

    const initialTimer = setTimeout(() => {
      void loadNotifications(checkMounted);
    }, 0);

    const intervalId = setInterval(() => {
      void loadNotifications(checkMounted);
    }, POLL_INTERVAL_MS);

    return () => {
      isMounted = false;
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  }, [isAuthLoading, user, loadNotifications]);

  const unreadItems = items.filter((item) => !item.isRead);
  const unreadCount = unreadItems.length;

  const handleMarkAsRead = async (id: string) => {
    try {
      const updated = await notificationsApi.markAsRead(id);
      setItems((current) =>
        current.map((entry) =>
          entry.id === id ? { ...entry, ...updated, isRead: true } : entry
        )
      );
      setErrorMessage(null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof ApiClientError && err.message
          ? err.message
          : "Could not mark notification as read."
      );
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0 || isMarkingAll) return;
    setIsMarkingAll(true);
    try {
      const ids = unreadItems.map((item) => item.id);
      await notificationsApi.markAllAsRead(ids);
      setItems((current) => current.map((entry) => ({ ...entry, isRead: true })));
      setErrorMessage(null);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof ApiClientError && err.message
          ? err.message
          : "Could not mark all notifications as read."
      );
    } finally {
      setIsMarkingAll(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen && user) {
            void loadNotifications();
          }
        }}
        className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-destructive-foreground">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
        <span className="sr-only">Notifications</span>
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 sm:w-96 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-lg">
          <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Notifications
              </h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  disabled={isMarkingAll}
                  onClick={() => void handleMarkAllAsRead()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                >
                  {isMarkingAll ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <CheckCheck className="size-3" />
                  )}
                  <span>Read all</span>
                </button>
              )}
              <button
                type="button"
                disabled={isFetching}
                aria-label="Refresh notifications"
                className="inline-flex items-center gap-1 rounded p-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                onClick={() => void loadNotifications()}
              >
                <RefreshCw
                  className={`size-3.5 ${isFetching ? "animate-spin" : ""}`}
                />
              </button>
            </div>
          </div>

          {errorMessage ? (
            <div role="alert" className="space-y-2 py-4 text-center">
              <p className="text-xs text-destructive">{errorMessage}</p>
              <button
                type="button"
                onClick={() => void loadNotifications()}
                className="text-xs font-medium text-primary hover:underline"
              >
                Try again
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {isFetching ? "Loading notifications..." : "No notifications yet."}
            </p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
              {items.map((item) => {
                const lessonHref =
                  item.courseId && item.lessonId
                    ? `/learn/${item.courseId}/${item.lessonId}`
                    : item.courseId
                      ? `/course/${item.courseId}`
                      : null;

                return (
                  <li
                    key={item.id}
                    className={`rounded-lg border p-2.5 text-xs transition-colors ${
                      item.isRead
                        ? "border-border/50 bg-muted/30"
                        : "border-primary/25 bg-primary/5 dark:bg-primary/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-foreground">
                        {item.title}
                      </p>
                      {!item.isRead && (
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-primary" />
                      )}
                    </div>
                    <p className="mt-1 leading-relaxed text-muted-foreground">
                      {item.textMsg}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-muted-foreground">
                        {formatNotificationDate(item.createdAt)}
                      </span>
                      <div className="flex items-center gap-3">
                        {lessonHref && (
                          <Link
                            href={lessonHref}
                            onClick={() => {
                              setOpen(false);
                              if (!item.isRead) {
                                void handleMarkAsRead(item.id);
                              }
                            }}
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <span>Open</span>
                            <ExternalLink className="size-3" />
                          </Link>
                        )}
                        {!item.isRead && (
                          <button
                            type="button"
                            className="font-medium text-primary hover:underline"
                            onClick={() => void handleMarkAsRead(item.id)}
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

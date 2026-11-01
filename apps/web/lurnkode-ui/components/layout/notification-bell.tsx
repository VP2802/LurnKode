"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Bell,
  BellOff,
  Check,
  CheckCheck,
  Loader2,
  MessageSquare,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { notificationsApi, BackendNotification } from "@/lib/api";

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (isNaN(diffInSeconds) || diffInSeconds < 0) return "Just now";
    if (diffInSeconds < 60) return "Just now";
    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes < 60) return `${diffInMinutes}m ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}h ago`;
    const diffInDays = Math.floor(diffInHours / 24);
    if (diffInDays < 7) return `${diffInDays}d ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export function NotificationBell() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<BackendNotification[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await notificationsApi.list();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.error("Failed to load notifications:", err);
      return [];
    }
  }, []);

  // Initial load and periodic polling every 30s
  useEffect(() => {
    if (!user) return;

    let isMounted = true;

    loadNotifications().then((data) => {
      if (isMounted) {
        setNotifications(data);
        setIsLoading(false);
      }
    });

    const interval = setInterval(() => {
      loadNotifications().then((data) => {
        if (isMounted) {
          setNotifications(data);
        }
      });
    }, 30000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [user, loadNotifications]);

  // Refetch when dropdown is opened
  const handleToggle = () => {
    if (!isOpen && user) {
      loadNotifications().then((data) => {
        setNotifications(data);
      });
    }
    setIsOpen((prev) => !prev);
  };

  // Close dropdown on click outside or escape key
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    try {
      await notificationsApi.markAsRead(id);
    } catch (err) {
      console.error(`Failed to mark notification ${id} as read:`, err);
      // Re-fetch to sync state in case of error
      loadNotifications().then(setNotifications);
    }
  };

  const handleMarkAllAsRead = async () => {
    const unreadList = notifications.filter((n) => !n.isRead);
    if (unreadList.length === 0) return;

    setIsMarkingAll(true);
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));

    try {
      await notificationsApi.markAllAsRead(unreadList.map((n) => n.id));
    } catch (err) {
      console.error("Failed to mark all notifications as read:", err);
      loadNotifications().then(setNotifications);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="relative" ref={containerRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Notifications"
        aria-expanded={isOpen}
        className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="size-4" />
        <span className="sr-only">Notifications</span>

        {/* Unread Badge */}
        {user && unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-xs animate-in zoom-in-75">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown */}
      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 origin-top-right rounded-2xl border border-border bg-card p-0 text-foreground shadow-xl ring-1 ring-black/5 animate-in fade-in zoom-in-95 duration-150 z-50 overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-border/70 px-4 py-3 bg-muted/30">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-foreground">Notifications</h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {unreadCount} new
                </span>
              )}
            </div>

            {user && unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                disabled={isMarkingAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-primary disabled:opacity-50"
              >
                {isMarkingAll ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <CheckCheck className="size-3.5" />
                )}
                <span>Mark all as read</span>
              </button>
            )}
          </div>

          {/* Body */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-border/40">
            {!user ? (
              <div className="flex flex-col items-center justify-center px-6 py-8 text-center text-muted-foreground">
                <Bell className="size-8 text-muted-foreground/40 mb-2" />
                <p className="text-xs font-medium text-foreground">Sign in to view notifications</p>
                <p className="text-[11px] text-muted-foreground mt-0.5 mb-3">
                  You need to be logged in to receive activity updates.
                </p>
                <Link
                  href="/login"
                  onClick={() => setIsOpen(false)}
                  className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                  Sign In
                </Link>
              </div>
            ) : isLoading && notifications.length === 0 ? (
              <div className="flex items-center justify-center py-10 text-muted-foreground">
                <Loader2 className="size-5 animate-spin text-primary" />
                <span className="ml-2 text-xs">Loading notifications...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center text-muted-foreground">
                <div className="flex size-10 items-center justify-center rounded-full bg-muted/60 mb-2.5">
                  <BellOff className="size-5 text-muted-foreground/60" />
                </div>
                <p className="text-xs font-medium text-foreground">No notifications yet</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  When someone replies to your questions or posts updates, they will appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isUnread = !item.isRead;
                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      if (isUnread) handleMarkAsRead(item.id);
                    }}
                    className={`group relative flex items-start gap-3 p-3.5 text-left transition-colors cursor-pointer ${
                      isUnread
                        ? "bg-primary/5 hover:bg-primary/10 border-l-2 border-primary"
                        : "hover:bg-muted/50 opacity-85"
                    }`}
                  >
                    {/* Icon indicator */}
                    <div
                      className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg ${
                        isUnread
                          ? "bg-primary/15 text-primary"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <MessageSquare className="size-3.5" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0 pr-4">
                      <div className="flex items-baseline justify-between gap-2">
                        <p
                          className={`text-xs truncate ${
                            isUnread
                              ? "font-semibold text-foreground"
                              : "font-medium text-muted-foreground"
                          }`}
                        >
                          {item.title}
                        </p>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {item.textMsg}
                      </p>
                    </div>

                    {/* Actions: Mark read button on hover if unread */}
                    {isUnread && (
                      <button
                        type="button"
                        title="Mark as read"
                        onClick={(e) => handleMarkAsRead(item.id, e)}
                        className="absolute right-3 top-3.5 opacity-0 group-hover:opacity-100 flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-all"
                      >
                        <Check className="size-3.5" />
                      </button>
                    )}

                    {/* Dot indicator if unread */}
                    {isUnread && (
                      <span className="absolute right-2.5 top-4 size-1.5 rounded-full bg-primary group-hover:opacity-0 transition-opacity" />
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          {user && notifications.length > 0 && (
            <div className="border-t border-border/70 px-4 py-2 bg-muted/20 text-center">
              <span className="text-[11px] text-muted-foreground">
                Showing {notifications.length} notification{notifications.length > 1 ? "s" : ""}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

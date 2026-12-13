"use client";

import Link from "next/link";
import {
  ChevronRight,
  GraduationCap,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/layout/user-menu";
import { NotificationBell } from "@/components/layout/notification-bell";
import { useAuth } from "@/lib/auth-context";

export function StudioHeader() {
  const { user } = useAuth();
  const isAdmin = user?.role === "Admin";

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-border bg-card/90 backdrop-blur-sm px-6">
      {/* Left section: Logo + Studio Badge + Breadcrumbs */}
      <div className="flex items-center gap-4">
        {/* Brand Logo with Cap Icon & Studio Badge */}
        <div className="flex items-center gap-2.5">
          <Link
            href="/studio/courses"
            className="flex items-center gap-2 text-xl font-bold tracking-tight text-primary transition-opacity hover:opacity-90"
          >
            <GraduationCap className="size-5.5 text-primary shrink-0" />
            <span className="bg-gradient-to-r from-primary to-indigo-500 bg-clip-text text-transparent">
              LurnKode
            </span>
          </Link>
          <span className="rounded-md border border-border bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 shadow-2xs dark:bg-slate-800 dark:text-slate-300">
            Studio
          </span>
        </div>

        {/* Breadcrumb separator and title */}
        <div className="flex items-center gap-1.5 text-sm">
          <ChevronRight className="size-3.5 text-muted-foreground/60" />
          <span className="font-medium text-foreground">My Courses</span>
        </div>
      </div>

      {/* Right section: Admin Portal Switch (Admin only), Notifications & User Profile */}
      <div className="flex items-center gap-3">
        {isAdmin && (
          <Link href="/admin">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 rounded-lg border-amber-300 bg-amber-50 px-3 font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              <ShieldCheck className="size-3.5" />
              <span>Admin Portal</span>
            </Button>
          </Link>
        )}

        {/* Notification Bell */}
        <NotificationBell />

        {/* User Account & Dropdown */}
        <UserMenu />
      </div>
    </header>
  );
}

"use client";

import { useEffect, useState } from "react";
import { BookOpen, Users, CheckCircle2, TrendingUp, RefreshCw, AlertCircle } from "lucide-react";
import { adminApi, ApiClientError, BackendAdminLearningStats } from "@/lib/api";

export function AdminStatsView() {
  const [stats, setStats] = useState<BackendAdminLearningStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const loadStats = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await adminApi.getLearningStats();
        if (isMounted) {
          setStats(data);
        }
      } catch (err) {
        if (isMounted) {
          if (err instanceof ApiClientError) {
            if (err.statusCode === 403) {
              setError("Access denied. Admin role is required to view system learning stats.");
            } else {
              setError(err.message || "Failed to load learning stats.");
            }
          } else {
            setError("Failed to load learning stats.");
          }
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadStats();

    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-lg border border-border bg-card p-5"
          />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-6 text-destructive">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 size-5 shrink-0" />
          <div className="space-y-3">
            <p className="text-sm font-medium">{error}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const cards = [
    {
      label: "Total Courses",
      value: stats?.totalCourses ?? 0,
      sub: `${stats?.publishedCourses ?? 0} published · ${stats?.draftCourses ?? 0} draft`,
      icon: BookOpen,
    },
    {
      label: "Total Enrollments",
      value: stats?.totalEnrollments ?? 0,
      sub: "Across all courses",
      icon: Users,
    },
    {
      label: "Completed Enrollments",
      value: stats?.completedEnrollments ?? 0,
      sub: "Learners reaching final lesson",
      icon: CheckCircle2,
    },
    {
      label: "Completion Rate",
      value: `${stats?.completionRate ?? 0}%`,
      sub: "Overall course completion",
      icon: TrendingUp,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          System Learning Overview
        </h2>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-lg border border-border bg-card p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-muted-foreground">
                  {card.label}
                </span>
                <Icon className="size-4 text-primary" />
              </div>
              <div className="mt-2 text-2xl font-bold text-foreground">
                {card.value}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {stats?.courses && stats.courses.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-foreground">
            Course Breakdown
          </h3>
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Course</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Enrollments</th>
                  <th className="px-4 py-3 text-right font-medium">Completed</th>
                  <th className="px-4 py-3 text-right font-medium">Completion Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {stats.courses.map((course) => (
                  <tr key={course.courseId} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium text-foreground">
                      {course.title}
                    </td>
                    <td className="px-4 py-3 capitalize text-muted-foreground">
                      {course.status}
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      {course.enrollmentCount}
                    </td>
                    <td className="px-4 py-3 text-right text-foreground">
                      {course.completedCount}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-foreground">
                      {course.completionRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChapterSection } from "@/components/course/chapter-section";
import { LeaveCourseDialog } from "@/components/course/leave-course-dialog";
import { ReportContentDialog } from "@/components/course/report-content-dialog";
import { CourseDetail, CoursePrerequisite, Chapter, Lesson } from "@/types/course";
import { Button } from "@/components/ui/button";
import {
  API_ERROR_CODES,
  ApiClientError,
  coursesApi,
  enrollmentsApi,
  adaptBackendCourseDetail,
  adaptCoursePrerequisites,
} from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import {
  PlayCircle,
  BookOpen,
  LogOut,
  CheckCircle2,
  X,
  Loader2,
  AlertTriangle,
  ExternalLink,
  Flag,
} from "lucide-react";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PrerequisiteErrorState {
  message: string;
  missingPrerequisites: CoursePrerequisite[];
}

function isPrerequisiteError(err: unknown): err is ApiClientError {
  if (!(err instanceof ApiClientError)) return false;
  const code = String(err.code || "").toUpperCase();
  return (
    code === API_ERROR_CODES.PREREQUISITE_NOT_MET ||
    code === API_ERROR_CODES.COURSE_PREREQUISITE_NOT_MET ||
    code.includes("PREREQUISITE") ||
    err.message.toLowerCase().includes("prerequisite")
  );
}

function extractMissingPrerequisites(
  details: unknown,
  knownPrerequisites: CoursePrerequisite[]
): CoursePrerequisite[] {
  if (details && typeof details === "object") {
    const record = details as Record<string, unknown>;
    const rawList =
      record.missingPrerequisites ??
      record.prerequisites ??
      record.requiredCourses;
    if (Array.isArray(rawList) && rawList.length > 0) {
      return rawList
        .map((item): CoursePrerequisite | null => {
          if (typeof item === "string") {
            const matched = knownPrerequisites.find((p) => p.id === item);
            return matched ?? { id: item, title: "Prerequisite Course", isCompleted: false };
          }
          if (item && typeof item === "object") {
            const obj = item as Record<string, unknown>;
            const id = String(obj.prerequisiteCourseId ?? obj.courseId ?? obj.id ?? "");
            if (!id) return null;
            return {
              id,
              title: String(obj.title ?? "Prerequisite Course"),
              isCompleted: false,
            };
          }
          return null;
        })
        .filter((p): p is CoursePrerequisite => p !== null);
    }
  }
  return knownPrerequisites.filter((p) => !p.isCompleted);
}

interface CourseDetailContentProps {
  course: CourseDetail;
}

export function CourseDetailContent({ course }: CourseDetailContentProps) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();

  const isInstructorOrAdmin =
    user && (user.role === "Instructor" || user.role === "Admin");

  // Enrollment state & chapters initialized from server props
  const [isEnrolledState, setIsEnrolledState] = useState<boolean>(() => {
    return course.status !== "not_enrolled";
  });
  const isEnrolled = Boolean(isInstructorOrAdmin || isEnrolledState);

  const [progress, setProgress] = useState<number>(() => {
    return course.overallProgress || 0;
  });
  const [chapters, setChapters] = useState<Chapter[]>(course.chapters);
  const [prerequisites, setPrerequisites] = useState<CoursePrerequisite[]>(
    course.prerequisites ?? []
  );
  const [prerequisiteError, setPrerequisiteError] =
    useState<PrerequisiteErrorState | null>(null);
  const [showPrereqConfirm, setShowPrereqConfirm] = useState(false);
  const [isLoadingEnrollment, setIsLoadingEnrollment] = useState(false);

  const [isLeaveDialogOpen, setIsLeaveDialogOpen] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  // Active lesson
  const firstAvailableLessonId =
    chapters[0]?.lessons.find((l) => l.status !== "locked")?.id ||
    chapters[0]?.lessons[0]?.id;

  const [activeLesson, setActiveLesson] = useState<string | undefined>(
    firstAvailableLessonId
  );

  // Synchronize client-side enrollment with backend token
  useEffect(() => {
    let isMounted = true;

    void Promise.resolve().then(async () => {
      if (!isAuthenticated || !user) {
        return;
      }

      // Instructors & Admins: Fetch live chapters unlocked for preview
      if (user.role === "Instructor" || user.role === "Admin") {
        try {
          const rawDetail = await coursesApi.getById(course.id);
          if (isMounted && rawDetail) {
            const unlockedChapters: Chapter[] = rawDetail.chapters.map((ch) => ({
              id: ch.id,
              chapterNumber: ch.orderIndex,
              title: ch.title,
              createdAt: new Date(ch.createdAt).toLocaleDateString("en-US"),
              isLocked: false,
              lessons: ch.lessons.map((l) => ({
                id: l.id,
                orderIndex: `${ch.orderIndex}.${l.orderIndex}`,
                lessonNumber: l.orderIndex,
                title: l.title,
                materials: ["markdown"],
                status: "in_progress",
                duration: "20 min",
              })),
            }));
            setChapters(unlockedChapters);
            const parsedPrereqs = adaptCoursePrerequisites(
              rawDetail.prerequisites
            );
            setPrerequisites(parsedPrereqs);
          }
        } catch {
          // Fallback to static
        }
        return;
      }

      // Learner: Check enrolled courses
      try {
        const [enrollments, rawDetail] = await Promise.all([
          enrollmentsApi.getMyEnrollments(),
          coursesApi.getById(course.id).catch(() => null),
        ]);

        if (!isMounted) return;

        const completedCourseIds = new Set(
          enrollments
            .filter((e) => e.status === "completed" || (e.progress ?? 0) >= 100)
            .map((e) => e.courseId)
        );

        const myEnrollment = enrollments.find(
          (e) => e.courseId === course.id || e.courseId === course.id.replace("c-", "")
        );

        if (rawDetail) {
          setPrerequisites(
            adaptCoursePrerequisites(rawDetail.prerequisites, completedCourseIds)
          );
        }

        if (myEnrollment) {
          setIsEnrolledState(true);
          if (rawDetail) {
            const adapted = adaptBackendCourseDetail(rawDetail, myEnrollment, enrollments);
            setChapters(adapted.chapters);
            setProgress(adapted.overallProgress);
            const firstUnlocked =
              adapted.chapters[0]?.lessons.find((l) => l.status !== "locked")?.id ||
              adapted.chapters[0]?.lessons[0]?.id;
            setActiveLesson(firstUnlocked);
          } else {
            setProgress(0);
          }
        } else {
          setIsEnrolledState(false);
          setProgress(0);
          if (rawDetail) {
            const adapted = adaptBackendCourseDetail(rawDetail, null, enrollments);
            setChapters(adapted.chapters);
          }
        }
      } catch (err) {
        console.error("Failed to query live enrollment status", err);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [course.id, isAuthenticated, user]);

  const handleSelectLesson = (lesson: Lesson) => {
    if (!isAuthenticated) {
      router.push(`/auth/login?redirect=/course/${course.id}`);
      return;
    }

    if (!isEnrolled) {
      handleEnroll();
      return;
    }

    if (lesson.status === "locked" && user?.role === "Learner") {
      setNotification("This lesson is locked. Complete earlier lessons to unlock.");
      setTimeout(() => setNotification(null), 3000);
      return;
    }

    setActiveLesson(lesson.id);
    router.push(`/learn/${course.id}/${lesson.id}`);
  };

  const handleEnroll = async (bypassAdvisory = false) => {
    if (!isAuthenticated) {
      router.push(`/auth/login?redirect=/course/${course.id}`);
      return;
    }

    if (user?.role === "Instructor") {
      setNotification("Instructors cannot enroll as learners. You can manage this course in Creator Studio.");
      setTimeout(() => setNotification(null), 4000);
      return;
    }

    const uncompletedPrereqs = prerequisites.filter((p) => !p.isCompleted);
    if (!bypassAdvisory && uncompletedPrereqs.length > 0) {
      setShowPrereqConfirm(true);
      return;
    }

    setShowPrereqConfirm(false);

    try {
      setIsLoadingEnrollment(true);
      setPrerequisiteError(null);
      await enrollmentsApi.enroll(course.id);
      setIsEnrolledState(true);
      setNotification("Successfully enrolled in this course! Happy learning.");

      // Refresh detail and unlock lessons
      const [enrollments, rawDetail] = await Promise.all([
        enrollmentsApi.getMyEnrollments(),
        coursesApi.getById(course.id).catch(() => null),
      ]);
      const myEnrollment = enrollments.find(
        (e) => e.courseId === course.id || e.courseId === course.id.replace("c-", "")
      );
      if (rawDetail && myEnrollment) {
        const adapted = adaptBackendCourseDetail(rawDetail, myEnrollment, enrollments);
        setChapters(adapted.chapters);
        setProgress(adapted.overallProgress);
      }
    } catch (err: unknown) {
      if (isPrerequisiteError(err)) {
        const missing = extractMissingPrerequisites(err.details, prerequisites);
        setPrerequisiteError({
          message:
            err.message ||
            "You must complete the prerequisite course(s) before enrolling in this course.",
          missingPrerequisites: missing,
        });
      } else {
        const errorMsg =
          err instanceof ApiClientError
            ? err.message
            : (err as Error)?.message || "";
        if (errorMsg.includes("already enrolled") || errorMsg.includes("409")) {
          setIsEnrolledState(true);
          setNotification("You are already enrolled in this course.");
        } else {
          setNotification(
            errorMsg || "Failed to enroll in this course. Please try again."
          );
        }
        setTimeout(() => setNotification(null), 4000);
      }
    } finally {
      setIsLoadingEnrollment(false);
    }
  };

  const handleConfirmLeave = async () => {
    try {
      setIsLeaving(true);
      await enrollmentsApi.unenroll(course.id);
      setIsEnrolledState(false);
      setProgress(0);
      setChapters((prev) =>
        prev.map((ch, idx) => ({
          ...ch,
          isLocked: idx > 0,
          lessons: ch.lessons.map((l) => ({ ...l, status: "locked" })),
        }))
      );
      setIsLeaveDialogOpen(false);
      setNotification(`You have left "${course.title}". You can re-enroll at any time.`);
    } catch (err) {
      console.error("Failed to leave course via API", err);
      setNotification("Failed to leave course. Please try again.");
    } finally {
      setIsLeaving(false);
      setTimeout(() => setNotification(null), 4000);
    }
  };

  const handleResume = () => {
    const targetLessonId = activeLesson || firstAvailableLessonId;
    if (targetLessonId) {
      router.push(`/learn/${course.id}/${targetLessonId}`);
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 pb-12">
      {/* Inline Notification Banner */}
      {notification && (
        <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/10 px-4 py-3 text-xs font-medium text-foreground animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />
            <span>{notification}</span>
          </div>
          <button
            onClick={() => setNotification(null)}
            className="rounded p-1 text-muted-foreground hover:bg-primary/20 hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Unmet Prerequisite Alert Banner */}
      {prerequisiteError && (
        <div
          role="alert"
          className="rounded-xl border border-amber-500/40 bg-amber-50/90 p-4 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-2">
                <p className="font-semibold">
                  Prerequisite Required Before Enrollment
                </p>
                <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/90">
                  {prerequisiteError.message}
                </p>
                {prerequisiteError.missingPrerequisites.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {prerequisiteError.missingPrerequisites.map((prereq) => (
                      <Link
                        key={prereq.id}
                        href={`/course/${prereq.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-background/80 px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
                      >
                        <BookOpen className="size-3.5" />
                        <span>{prereq.title}</span>
                        <ExternalLink className="size-3" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPrerequisiteError(null)}
              aria-label="Dismiss prerequisite alert"
              className="rounded p-1 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Course Header Section */}
      <section className="flex flex-col gap-4">
        {/* Title & Enrollment Actions */}
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5">
            {course.category && (
              <span className="inline-flex items-center rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {course.category}
              </span>
            )}
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              {course.title}
            </h1>
            <p className="text-sm font-medium text-foreground">
              Instructor:{" "}
              <span className="text-foreground">{course.instructor}</span>
            </p>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (!isAuthenticated) {
                  router.push(`/auth/login?redirect=/course/${course.id}`);
                  return;
                }
                setIsReportDialogOpen(true);
              }}
              className="gap-1.5 text-xs text-muted-foreground hover:border-destructive/40 hover:text-destructive"
            >
              <Flag className="size-3.5" />
              <span>Report</span>
            </Button>

            {isEnrolled ? (
              <>
                {user?.role === "Learner" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsLeaveDialogOpen(true)}
                    className="gap-1.5 text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive border-border transition-colors"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Leave Course</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  onClick={handleResume}
                  className="gap-1.5 text-xs font-semibold shadow-xs"
                >
                  {progress >= 100 ? (
                    <BookOpen className="h-4 w-4" />
                  ) : (
                    <PlayCircle className="h-4 w-4" />
                  )}
                  <span>
                    {progress >= 100
                      ? "Review Course"
                      : progress > 0
                      ? "Continue Learning"
                      : "Start Learning"}
                  </span>
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={isLoadingEnrollment}
                onClick={() => void handleEnroll()}
                className="gap-1.5 text-xs font-semibold shadow-xs bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {isLoadingEnrollment ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <BookOpen className="h-4 w-4" />
                )}
                <span>Enroll Now</span>
              </Button>
            )}
          </div>
        </div>

        {/* Description & Overall Progress Status row */}
        <div className="mt-1 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
            {course.description}
          </p>

          {/* Micro-progress bar section */}
          <div className="flex flex-col gap-1.5 shrink-0 min-w-[240px] sm:min-w-[280px]">
            <div className="flex items-center justify-between text-xs font-medium text-foreground">
              <span>Overall progress status</span>
              <span className="text-muted-foreground">
                {progress}%
              </span>
            </div>

            {/* Micro-progress Bar */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-primary transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>
        {/* Recommended Prerequisites Advisory Banner (Non-blocking) */}
        {prerequisites.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-4 shadow-2xs dark:border-amber-500/25 dark:bg-amber-950/25">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" />
                <h2 className="text-sm font-semibold text-foreground">
                  Recommended Prerequisites
                </h2>
              </div>
              <span className="text-xs text-muted-foreground">
                Recommended before enrolling — you can still enroll anytime
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {prerequisites.map((prereq) => {
                const isCourseUuid = UUID_REGEX.test(prereq.id);
                const content = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-foreground">
                        {prereq.title}
                      </p>
                      {prereq.description && (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                          {prereq.description}
                        </p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {prereq.isCompleted ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="size-3" />
                          Completed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          Recommended
                        </span>
                      )}
                      {isCourseUuid && (
                        <ExternalLink className="size-3.5 text-muted-foreground" />
                      )}
                    </div>
                  </>
                );

                return (
                  <li key={prereq.id}>
                    {isCourseUuid ? (
                      <Link
                        href={`/course/${prereq.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/80 px-3 py-2.5 text-xs transition-colors hover:border-primary/50 hover:bg-muted/40"
                      >
                        {content}
                      </Link>
                    ) : (
                      <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/80 px-3 py-2.5 text-xs">
                        {content}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Chapters & Lessons List */}
      <section className="flex flex-col gap-5">
        {chapters.map((chapter) => (
          <ChapterSection
            key={chapter.id}
            chapter={chapter}
            activeLessonId={activeLesson}
            onSelectLesson={handleSelectLesson}
            defaultExpanded={!chapter.isLocked}
          />
        ))}
      </section>

      {/* Recommended Prerequisites Confirmation Modal (Non-blocking) */}
      {showPrereqConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="prereq-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="size-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <h3
                  id="prereq-confirm-title"
                  className="text-base font-semibold text-foreground"
                >
                  Recommended Prerequisites
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  This course recommends prior familiarity with the following
                  topic(s) before enrolling. You can still enroll and learn at
                  your own pace:
                </p>
                <ul className="space-y-1.5 rounded-lg border border-amber-500/25 bg-amber-50/60 px-3 py-2.5 text-xs font-medium text-foreground dark:bg-amber-950/30">
                  {prerequisites
                    .filter((p) => !p.isCompleted)
                    .map((prereq) => (
                      <li key={prereq.id} className="flex items-center gap-2">
                        <BookOpen className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span className="truncate">{prereq.title}</span>
                      </li>
                    ))}
                </ul>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPrereqConfirm(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isLoadingEnrollment}
                onClick={() => void handleEnroll(true)}
                className="gap-1.5"
              >
                {isLoadingEnrollment && (
                  <Loader2 className="size-3.5 animate-spin" />
                )}
                <span>Continue &amp; Enroll</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Course Confirmation Dialog */}
      <LeaveCourseDialog
        isOpen={isLeaveDialogOpen}
        courseTitle={course.title}
        onConfirm={handleConfirmLeave}
        onClose={() => setIsLeaveDialogOpen(false)}
        isLeaving={isLeaving}
      />

      {/* Moderation Report Dialog */}
      <ReportContentDialog
        isOpen={isReportDialogOpen}
        targetType="course"
        targetId={course.id}
        targetLabel={course.title}
        onClose={() => setIsReportDialogOpen(false)}
        onSubmitted={() => {
          setNotification("Your content report has been submitted for review.");
          setTimeout(() => setNotification(null), 4000);
        }}
      />
    </div>
  );
}

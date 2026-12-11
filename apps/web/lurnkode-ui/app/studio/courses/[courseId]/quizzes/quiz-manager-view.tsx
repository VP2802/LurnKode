"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Plus,
  FileQuestion,
  Award,
  Users,
  Code2,
  BookOpen,
  ArrowLeft,
  ShieldAlert,
  Loader2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  QuizBuilderDialog,
  StudioLessonOption,
} from "@/components/studio/quiz-builder-dialog";
import { QuizSubmissionsDialog } from "@/components/studio/quiz-submissions-dialog";
import { CourseDetail } from "@/types/course";
import {
  ApiClientError,
  assessmentsApi,
  adaptBackendCodingAssignment,
  adaptBackendQuizQuestion,
} from "@/lib/api";
import { CodingAssignment, QuizQuestion } from "@/types/assessment";
import { useAuth } from "@/lib/auth-context";

interface QuizManagerViewProps {
  course: CourseDetail;
}

interface LessonAssessmentSummary {
  lesson: StudioLessonOption;
  questions: QuizQuestion[];
  codingAssignment: CodingAssignment | null;
}

export function QuizManagerView({ course }: QuizManagerViewProps) {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [summaries, setSummaries] = useState<LessonAssessmentSummary[]>([]);
  const [totalSubmissions, setTotalSubmissions] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Dialog states
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [builderLessonId, setBuilderLessonId] = useState<string | undefined>(
    undefined
  );
  const [builderTab, setBuilderTab] = useState<"mcq" | "coding">("mcq");

  const [submissionsTarget, setSubmissionsTarget] = useState<{
    lessonId?: string;
    lessonTitle?: string;
  } | null>(null);

  const lessons = useMemo<StudioLessonOption[]>(() => {
    const result: StudioLessonOption[] = [];
    course.chapters.forEach((ch) => {
      ch.lessons.forEach((l) => {
        result.push({
          id: l.id,
          title: l.title,
          chapterTitle: ch.title,
          orderLabel: l.orderIndex || `${ch.chapterNumber}.${l.lessonNumber}`,
        });
      });
    });
    return result;
  }, [course.chapters]);

  const isAuthorizedRole =
    user?.role === "Instructor" || user?.role === "Admin";

  const refreshData = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    if (isAuthLoading || !isAuthorizedRole) return;

    let isMounted = true;
    async function loadCourseAssessments() {
      setIsLoading(true);
      setLoadError(null);
      setIsForbidden(false);

      try {
        const [lessonResults, subsRes] = await Promise.all([
          Promise.all(
            lessons.map(async (lesson) => {
              const [mcqDtos, codingDto] = await Promise.all([
                assessmentsApi.listQuizQuestions(lesson.id).catch((err) => {
                  if (err instanceof ApiClientError && err.statusCode === 403) {
                    throw err;
                  }
                  return [];
                }),
                assessmentsApi
                  .getLessonCodingAssignment(lesson.id)
                  .catch((err) => {
                    if (err instanceof ApiClientError && err.statusCode === 403) {
                      throw err;
                    }
                    return null;
                  }),
              ]);

              return {
                lesson,
                questions: (mcqDtos ?? []).map(adaptBackendQuizQuestion),
                codingAssignment: codingDto
                  ? adaptBackendCodingAssignment(codingDto)
                  : null,
              };
            })
          ),
          assessmentsApi
            .listCourseSubmissions(course.id, { page: 1, limit: 1 })
            .catch(() => ({ data: [], meta: undefined })),
        ]);

        if (!isMounted) return;

        setSummaries(lessonResults);
        setTotalSubmissions(
          subsRes.meta?.totalItems ?? subsRes.data?.length ?? 0
        );
      } catch (err) {
        if (!isMounted) return;
        if (err instanceof ApiClientError && err.statusCode === 403) {
          setIsForbidden(true);
          setLoadError(
            err.message ||
              "You do not have permission to manage assessments for this course."
          );
        } else {
          setLoadError(
            err instanceof ApiClientError
              ? err.message
              : "Failed to load course assessments."
          );
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadCourseAssessments();

    return () => {
      isMounted = false;
    };
  }, [course.id, lessons, isAuthLoading, isAuthorizedRole, reloadKey]);

  if (!isAuthLoading && (!isAuthorizedRole || isForbidden)) {
    return (
      <div className="mx-auto max-w-2xl p-8 text-center space-y-4">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <ShieldAlert className="size-7" />
        </div>
        <h1 className="text-xl font-bold text-foreground">
          Access Denied (403 Forbidden)
        </h1>
        <p className="text-sm text-muted-foreground">
          {loadError ||
            "Only the course Instructor or an Admin can manage quizzes, coding assignments, and student submissions."}
        </p>
        <Link href="/studio/courses">
          <Button variant="outline" size="sm">
            Back to Studio Courses
          </Button>
        </Link>
      </div>
    );
  }

  const mcqLessonsCount = summaries.filter((s) => s.questions.length > 0).length;
  const codingLessonsCount = summaries.filter(
    (s) => s.codingAssignment !== null
  ).length;

  const handleOpenBuilder = (lessonId?: string, tab: "mcq" | "coding" = "mcq") => {
    setBuilderLessonId(lessonId || lessons[0]?.id);
    setBuilderTab(tab);
    setIsBuilderOpen(true);
  };

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 md:p-8">
      {/* Top Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground"
      >
        <Link
          href="/studio/courses"
          className="hover:text-foreground transition-colors flex items-center gap-1"
        >
          <ArrowLeft className="size-3.5" />
          <span>Studio Courses</span>
        </Link>
        <ChevronRight className="size-3.5 text-muted-foreground/60" />
        <span className="truncate max-w-[200px] text-foreground font-medium">
          {course.title}
        </span>
        <ChevronRight className="size-3.5 text-muted-foreground/60" />
        <span className="font-semibold text-foreground">
          Assessments &amp; Code Judge
        </span>
      </nav>

      {/* Hero Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary mb-2">
            <Award className="size-3.5" />
            Instructor Assessment Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Assessments: {course.title}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl">
            Manage automated MCQ quizzes, Docker Sandbox coding assignments,
            test cases, and inspect student submissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSubmissionsTarget({})}
            className="gap-1.5"
          >
            <Users className="size-4" />
            <span>All Submissions ({totalSubmissions})</span>
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={lessons.length === 0}
            onClick={() => handleOpenBuilder(lessons[0]?.id, "mcq")}
            className="gap-1.5 font-semibold"
          >
            <Plus className="size-4" />
            <span>Manage Assessments</span>
          </Button>
        </div>
      </div>

      {/* KPI Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Course Lessons</span>
            <BookOpen className="size-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{lessons.length}</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Lessons with MCQ</span>
            <FileQuestion className="size-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">
            {mcqLessonsCount}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Coding Assignments</span>
            <Code2 className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-foreground">
            {codingLessonsCount}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Total Submissions</span>
            <Users className="size-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-foreground">
            {totalSubmissions}
          </p>
        </div>
      </div>

      {/* Lesson Assessment List */}
      {isLoading ? (
        <div className="py-12 text-center space-y-2">
          <Loader2 className="size-7 animate-spin text-primary mx-auto" />
          <p className="text-xs text-muted-foreground">
            Loading course assessments...
          </p>
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-destructive/30 bg-card p-6 text-center space-y-3"
        >
          <AlertCircle className="size-7 text-destructive mx-auto" />
          <p className="text-xs text-destructive">{loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refreshData}
            className="gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            <span>Retry</span>
          </Button>
        </div>
      ) : lessons.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card/40 p-8 text-center space-y-2">
          <BookOpen className="size-8 text-muted-foreground mx-auto" />
          <h3 className="text-sm font-semibold text-foreground">
            No lessons in this course yet
          </h3>
          <p className="text-xs text-muted-foreground">
            Add chapters and lessons in the Course Builder before creating
            assessments.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {summaries.map(({ lesson, questions, codingAssignment }) => (
            <div
              key={lesson.id}
              className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <BookOpen className="size-3 text-primary" />
                  {lesson.chapterTitle}
                </span>
                <h3 className="text-base font-bold text-foreground">
                  {lesson.orderLabel} {lesson.title}
                </h3>

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
                  <span className="flex items-center gap-1">
                    <FileQuestion className="size-3.5 text-primary" />
                    <strong className="text-foreground">
                      {questions.length}
                    </strong>{" "}
                    MCQ questions
                  </span>
                  <span>&bull;</span>
                  <span className="flex items-center gap-1">
                    <Code2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                    {codingAssignment ? (
                      <span className="text-foreground font-medium">
                        {codingAssignment.title} (
                        {codingAssignment.testCases.length} tests)
                      </span>
                    ) : (
                      <span>No coding assignment</span>
                    )}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => handleOpenBuilder(lesson.id, "mcq")}
                  className="gap-1"
                >
                  <FileQuestion className="size-3.5" />
                  <span>MCQ ({questions.length})</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => handleOpenBuilder(lesson.id, "coding")}
                  className="gap-1"
                >
                  <Code2 className="size-3.5" />
                  <span>
                    {codingAssignment ? "Edit Coding" : "Add Coding"}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    setSubmissionsTarget({
                      lessonId: lesson.id,
                      lessonTitle: `${lesson.orderLabel} ${lesson.title}`,
                    })
                  }
                  className="gap-1 ml-auto"
                >
                  <Users className="size-3.5" />
                  <span>Submissions</span>
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assessment Builder Dialog */}
      {isBuilderOpen && (
        <QuizBuilderDialog
          key={`${builderLessonId}-${builderTab}`}
          courseTitle={course.title}
          lessons={lessons}
          initialLessonId={builderLessonId}
          initialTab={builderTab}
          isOpen={isBuilderOpen}
          onClose={() => setIsBuilderOpen(false)}
          onSaved={refreshData}
        />
      )}

      {/* Submissions & Grading Dialog */}
      <QuizSubmissionsDialog
        courseId={course.id}
        courseTitle={course.title}
        lessonId={submissionsTarget?.lessonId}
        lessonTitle={submissionsTarget?.lessonTitle}
        isOpen={submissionsTarget !== null}
        onClose={() => setSubmissionsTarget(null)}
      />
    </div>
  );
}

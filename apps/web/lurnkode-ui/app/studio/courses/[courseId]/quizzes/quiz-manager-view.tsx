"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Plus,
  FileQuestion,
  Award,
  Users,
  Clock,
  Edit3,
  Trash2,
  Eye,
  CheckCircle2,
  BookOpen,
  ArrowLeft,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { QuizBuilderDialog } from "@/components/studio/quiz-builder-dialog";
import { QuizSubmissionsDialog } from "@/components/studio/quiz-submissions-dialog";
import { ManualSubmissionsPanel } from "@/components/studio/manual-submissions-panel";
import { LessonQuizCard } from "@/components/learn/lesson-quiz-card";
import { Course, CourseWithHierarchy, Quiz } from "@/lib/db/schema";
import { mockDb } from "@/lib/db/mock-db";
import { assessmentsApi, LiveAssessmentAttempt, LiveAssessmentSummary } from "@/lib/api/assessments";

interface QuizManagerViewProps {
  course: Course;
  hierarchy: CourseWithHierarchy;
}

export function QuizManagerView({ course, hierarchy }: QuizManagerViewProps) {
  const [quizzes, setQuizzes] = useState<Quiz[]>(() =>
    mockDb.getQuizzes(course.id)
  );
  const [liveAssessments, setLiveAssessments] = useState<LiveAssessmentSummary[]>([]);
  const [liveAttemptsByAssessment, setLiveAttemptsByAssessment] = useState<Record<string, LiveAssessmentAttempt[]>>({});
  const [isLoadingLive, setIsLoadingLive] = useState(true);

  // Dialog states
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);
  const [submissionsQuiz, setSubmissionsQuiz] = useState<Quiz | null>(null);
  const [submissionsLiveAssessment, setSubmissionsLiveAssessment] = useState<LiveAssessmentSummary | null>(null);
  const [previewQuiz, setPreviewQuiz] = useState<{ title: string; lessonId: string } | null>(null);

  const loadLiveAttempts = async (assessments: LiveAssessmentSummary[]) => {
    const entries = await Promise.all(
      assessments.map(async (a) => [a.id, await assessmentsApi.listAssessmentAttempts(a.id)] as const)
    );
    return Object.fromEntries(entries);
  };

  const refreshQuizzes = async () => {
    setQuizzes([...mockDb.getQuizzes(course.id)]);
    try {
      const live = await assessmentsApi.listByCourse(course.id);
      setLiveAssessments(live);
      setLiveAttemptsByAssessment(await loadLiveAttempts(live));
    } finally {
      setIsLoadingLive(false);
    }
  };

  useEffect(() => {
    let active = true;
    assessmentsApi
      .listByCourse(course.id)
      .then(async (live) => {
        if (!active) return;
        setQuizzes([...mockDb.getQuizzes(course.id)]);
        setLiveAssessments(live);
        const attemptsMap = await loadLiveAttempts(live);
        if (active) setLiveAttemptsByAssessment(attemptsMap);
      })
      .finally(() => {
        if (active) setIsLoadingLive(false);
      });

    return () => {
      active = false;
    };
  }, [course.id]);

  const handleOpenCreate = () => {
    setEditingQuiz(null);
    setIsBuilderOpen(true);
  };

  const handleOpenEdit = (quiz: Quiz) => {
    setEditingQuiz(quiz);
    setIsBuilderOpen(true);
  };

  const handleDeleteQuiz = (quizId: string) => {
    if (confirm("Are you sure you want to delete this quiz and its local attempt history?")) {
      mockDb.deleteQuiz(quizId);
      void refreshQuizzes();
    }
  };

  // Compute course-level quiz stats
  const totalQuizzes = liveAssessments.length + quizzes.length;
  let totalSubmissions = 0;
  let totalPassed = 0;
  let scoreSum = 0;

  quizzes.forEach((q) => {
    const stats = mockDb.getQuizStatistics(q.id);
    totalSubmissions += stats.totalSubmissions;
    totalPassed += stats.attempts.filter((a) => a.passed).length;
    scoreSum += stats.attempts.reduce((acc, a) => acc + a.score, 0);
  });

  Object.values(liveAttemptsByAssessment).forEach((attempts) => {
    totalSubmissions += attempts.length;
    attempts.forEach((a) => {
      scoreSum += a.score;
      const pct = a.maxScore > 0 ? Math.round((a.score / a.maxScore) * 100) : 0;
      if (a.status === "completed" && pct >= 70) totalPassed += 1;
    });
  });

  const avgScore =
    totalSubmissions > 0 ? (scoreSum / totalSubmissions).toFixed(1) : "—";
  const overallPassRate =
    totalSubmissions > 0 ? `${Math.round((totalPassed / totalSubmissions) * 100)}%` : "—";

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 md:p-8">
      {/* Top Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-muted-foreground">
        <Link href="/studio/courses" className="hover:text-foreground transition-colors flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Studio Courses</span>
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
        <span className="truncate max-w-[200px] text-foreground font-medium">
          {course.title}
        </span>
        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />
        <span className="font-semibold text-foreground">Quiz Management</span>
      </nav>

      {/* Hero Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-5">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary mb-2">
            <Award className="h-3.5 w-3.5" />
            Instructor Assessment Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Quizzes &amp; Assessments: {course.title}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-2xl">
            Create and publish auto-graded MCQ and programming assessments for this course.
            Configure time limits, passing thresholds, and preview the learner experience.
          </p>
        </div>

        <Button
          onClick={handleOpenCreate}
          size="sm"
          className="gap-2 font-semibold shadow-xs shrink-0 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          <span>Create New Assessment</span>
        </Button>
      </div>

      {/* KPI Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Total Assessments</span>
            <FileQuestion className="h-4 w-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{totalQuizzes}</p>
          <p className="text-[11px] text-muted-foreground">Published &amp; local drafts</p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Live M3 Assessments</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {liveAssessments.length}
          </p>
          <p className="text-[11px] text-muted-foreground">Synced with Assessment Service</p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Average Score</span>
            <Award className="h-4 w-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-foreground">{avgScore}</p>
          <p className="text-[11px] text-muted-foreground">Local quiz attempts</p>
        </div>

        <div className="rounded-xl border bg-card p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>Pass Rate</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <p className="text-2xl font-bold text-foreground">{overallPassRate}</p>
          <p className="text-[11px] text-muted-foreground">Meeting passing threshold</p>
        </div>
      </div>

      {/* Quizzes List Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <span>Course Assessments</span>
            <span className="text-xs font-normal text-muted-foreground">({totalQuizzes})</span>
          </h2>
        </div>

        {isLoadingLive && totalQuizzes === 0 ? (
          <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
            Loading course assessments...
          </div>
        ) : totalQuizzes === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/40 p-8 text-center space-y-3">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <FileQuestion className="size-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">
              No assessments in this course yet
            </h3>
            <p className="max-w-md text-xs text-muted-foreground">
              Create your first assessment to evaluate learner understanding with auto-graded MCQ and sandboxed code questions.
            </p>
            <Button size="sm" onClick={handleOpenCreate} className="gap-1.5 text-xs">
              <Plus className="size-3.5" />
              <span>Create Assessment</span>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Live M3 Assessments */}
            {liveAssessments.map((assessment) => {
              const minutes = assessment.timeLimitSec
                ? Math.round(assessment.timeLimitSec / 60)
                : 0;
              return (
                <div
                  key={assessment.id}
                  className="rounded-xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        <span>{assessment.status ? assessment.status.toUpperCase() : "PUBLISHED"}</span>
                      </span>

                      <span className="text-[11px] font-medium text-muted-foreground">
                        Max attempts: {assessment.maxAttempts ?? "Unlimited"}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-foreground line-clamp-1">
                        {assessment.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
                        {assessment.description || "Published course assessment backed by M3 Assessment Service."}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1 flex-wrap">
                      {assessment.items && (
                        <>
                          <span className="flex items-center gap-1">
                            <FileQuestion className="h-3.5 w-3.5 text-primary" />
                            <strong className="text-foreground">{assessment.items.length}</strong> questions
                          </span>
                          <span>&bull;</span>
                        </>
                      )}
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {minutes > 0 ? `${minutes} min` : "No time limit"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/80 pt-3.5 gap-2">
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() =>
                          setPreviewQuiz({
                            title: assessment.title,
                            lessonId: "preview",
                          })
                        }
                        className="gap-1 text-xs"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Preview</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => setSubmissionsLiveAssessment(assessment)}
                        className="gap-1 text-xs"
                      >
                        <Users className="h-3 w-3" />
                        <span>
                          Submissions ({(liveAttemptsByAssessment[assessment.id] ?? []).length})
                        </span>
                      </Button>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground">
                      M3 ID: {assessment.id.slice(0, 8)}
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Local Draft Quizzes */}
            {quizzes.map((quiz) => {
              const stats = mockDb.getQuizStatistics(quiz.id);

              let lessonTitle = "Course-wide Assessment";
              if (quiz.lesson_id) {
                for (const ch of hierarchy.chapters) {
                  const les = ch.lessons.find((l) => l.id === quiz.lesson_id);
                  if (les) {
                    lessonTitle = `${ch.title} -> 1.${les.order_index} ${les.title}`;
                    break;
                  }
                }
              }

              return (
                <div
                  key={quiz.id}
                  className="rounded-xl border bg-card p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] font-medium text-foreground truncate max-w-[260px]">
                        <BookOpen className="h-3 w-3 text-primary shrink-0" />
                        <span className="truncate">{lessonTitle}</span>
                      </span>

                      <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        Pass: &ge;{quiz.passing_score_percentage}%
                      </span>
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-foreground line-clamp-1">
                        {quiz.title}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-1 leading-relaxed">
                        {quiz.description || "No description provided."}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1 flex-wrap">
                      <span className="flex items-center gap-1">
                        <FileQuestion className="h-3.5 w-3.5 text-primary" />
                        <strong className="text-foreground">{quiz.questions.length}</strong> questions
                      </span>
                      <span>&bull;</span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {quiz.time_limit_minutes > 0 ? `${quiz.time_limit_minutes} min` : "No time limit"}
                      </span>
                      <span>&bull;</span>
                      <span className="flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-600" />
                        <strong className="text-foreground">{stats.totalSubmissions}</strong> submissions
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border/80 pt-3.5 gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => handleOpenEdit(quiz)}
                        className="gap-1 text-xs"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Edit</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          setPreviewQuiz({
                            title: quiz.title,
                            lessonId: quiz.lesson_id || "preview",
                          })
                        }
                        className="gap-1 text-xs text-muted-foreground hover:text-foreground"
                        title="Preview as Learner"
                      >
                        <Eye className="h-3 w-3" />
                        <span>Preview</span>
                      </Button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteQuiz(quiz.id)}
                      className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
                      title="Delete quiz"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ManualSubmissionsPanel
        courseId={course.id}
        lessonTitleById={Object.fromEntries(
          hierarchy.chapters.flatMap((ch) => ch.lessons.map((l) => [l.id, l.title]))
        )}
      />

      {/* Modals & Dialogs */}
      <QuizBuilderDialog
        courseId={course.id}
        courseTitle={course.title}
        initialQuiz={editingQuiz}
        chapters={hierarchy.chapters}
        isOpen={isBuilderOpen}
        onClose={() => {
          setIsBuilderOpen(false);
          setEditingQuiz(null);
        }}
        onSaved={() => {
          void refreshQuizzes();
        }}
      />

      {(submissionsQuiz || submissionsLiveAssessment) && (
        <QuizSubmissionsDialog
          quiz={submissionsQuiz}
          liveAssessment={submissionsLiveAssessment}
          isOpen={Boolean(submissionsQuiz || submissionsLiveAssessment)}
          onClose={() => {
            setSubmissionsQuiz(null);
            setSubmissionsLiveAssessment(null);
          }}
        />
      )}

      {/* Preview As Learner Modal */}
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-2xl border bg-card text-card-foreground shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between border-b px-6 py-3.5 bg-muted/40">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-primary" />
                <span className="font-bold text-sm">Learner Preview</span>
              </div>
              <button
                onClick={() => setPreviewQuiz(null)}
                className="text-muted-foreground hover:text-foreground p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto">
              <LessonQuizCard
                courseId={course.id}
                lessonId={previewQuiz.lessonId}
                lessonTitle={previewQuiz.title}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

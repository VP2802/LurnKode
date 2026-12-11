"use client";

import { useState, useEffect, useCallback } from "react";
import {
  CheckCircle2,
  XCircle,
  Award,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  HelpCircle,
  Lightbulb,
  Check,
  Flame,
  FileCheck2,
  Loader2,
  RefreshCw,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  assessmentsApi,
  adaptBackendLessonQuiz,
  adaptBackendQuizAttempt,
} from "@/lib/api";
import { LessonQuiz, QuizAttempt } from "@/types/assessment";

interface LessonQuizCardProps {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  onQuizCompleted?: (passed: boolean) => void;
  onSequentialBlocked?: (message: string) => void;
}

export function LessonQuizCard(props: LessonQuizCardProps) {
  return (
    <LessonQuizCardContent
      key={`${props.courseId}-${props.lessonId}`}
      {...props}
    />
  );
}

function LessonQuizCardContent({
  lessonId,
  lessonTitle,
  onQuizCompleted,
  onSequentialBlocked,
}: LessonQuizCardProps) {
  const [quiz, setQuiz] = useState<LessonQuiz | null>(null);
  const [allAttempts, setAllAttempts] = useState<QuizAttempt[]>([]);
  const [latestAttempt, setLatestAttempt] = useState<QuizAttempt | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSequentialLocked, setIsSequentialLocked] = useState(false);

  const [mode, setMode] = useState<"intro" | "taking" | "review">("intro");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const handleRetry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function fetchQuizData() {
      setIsLoading(true);
      setLoadError(null);
      setIsSequentialLocked(false);

      try {
        const [quizDto, attemptsDto] = await Promise.all([
          assessmentsApi.getLessonQuiz(lessonId),
          assessmentsApi.listMyQuizAttempts(lessonId).catch(() => []),
        ]);

        if (!isMounted) return;

        const adaptedQuiz = adaptBackendLessonQuiz(quizDto);
        const adaptedAttempts = (attemptsDto ?? [])
          .map(adaptBackendQuizAttempt)
          .sort(
            (a, b) =>
              new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
          );

        const mostRecent = adaptedAttempts[0] ?? adaptedQuiz.latestAttempt ?? null;

        setQuiz(adaptedQuiz);
        setAllAttempts(adaptedAttempts);
        setLatestAttempt(mostRecent);
        setMode(mostRecent ? "review" : "intro");
      } catch (err) {
        if (!isMounted) return;

        if (err instanceof ApiClientError) {
          if (err.statusCode === 404) {
            setQuiz(null);
            setLoadError(null);
          } else if (err.code === "SEQUENTIAL_PREREQUISITE_FAILED") {
            setIsSequentialLocked(true);
            setLoadError(
              err.message ||
                "You must complete the previous lesson before accessing this quiz."
            );
            onSequentialBlocked?.(err.message);
          } else {
            setLoadError(err.message || "Failed to load lesson quiz.");
          }
        } else {
          setLoadError("Unable to connect to assessment service. Please try again.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void fetchQuizData();

    return () => {
      isMounted = false;
    };
  }, [lessonId, reloadKey, onSequentialBlocked]);

  const handleStartQuiz = () => {
    setSelectedAnswers({});
    setCurrentIndex(0);
    setSubmitError(null);
    setMode("taking");
  };

  const handleSelectOption = (questionId: string, optionIndex: number) => {
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionId]: optionIndex,
    }));
  };

  const handleSubmitQuiz = async () => {
    if (!quiz) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const answers = quiz.questions
        .filter((q) => selectedAnswers[q.id] !== undefined)
        .map((q) => ({
          questionId: q.id,
          selectedOptionIndex: selectedAnswers[q.id],
        }));

      const attemptDto = await assessmentsApi.submitQuizAttempt(lessonId, {
        answers,
      });
      const attempt = adaptBackendQuizAttempt(attemptDto);

      setLatestAttempt(attempt);
      setAllAttempts((prev) => [attempt, ...prev]);
      setMode("review");

      if (attempt.passed) {
        onQuizCompleted?.(true);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "SEQUENTIAL_PREREQUISITE_FAILED") {
          setIsSequentialLocked(true);
          onSequentialBlocked?.(err.message);
        }
        setSubmitError(err.message || "Failed to submit quiz answers.");
      } else {
        setSubmitError("Network error while submitting quiz. Please retry.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <Loader2 className="size-7 animate-spin text-primary mx-auto" />
        <p className="text-xs text-muted-foreground">
          Loading quiz for &quot;{lessonTitle}&quot;...
        </p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="rounded-xl border border-destructive/30 bg-card p-6 text-center space-y-3"
      >
        {isSequentialLocked ? (
          <Lock className="size-8 text-amber-500 mx-auto" />
        ) : (
          <AlertCircle className="size-8 text-destructive mx-auto" />
        )}
        <h3 className="text-sm font-semibold text-foreground">
          {isSequentialLocked ? "Lesson Locked (Sequential Learning)" : "Unable to Load Quiz"}
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          {loadError}
        </p>
        {!isSequentialLocked && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleRetry}
            className="gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            <span>Retry</span>
          </Button>
        )}
      </div>
    );
  }

  if (!quiz || quiz.questions.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <HelpCircle className="size-9 text-muted-foreground mx-auto" />
        <h3 className="text-base font-semibold text-foreground">
          No quiz available for this lesson
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          The instructor has not configured an automated MCQ quiz for &quot;{lessonTitle}&quot;.
          Check the Coding Assignment tab or continue with the lesson materials.
        </p>
      </div>
    );
  }

  const answeredCount = Object.keys(selectedAnswers).length;
  const currentQuestion = quiz.questions[currentIndex];
  const passingPercent =
    quiz.totalPoints > 0
      ? Math.round((quiz.passingScore / quiz.totalPoints) * 100)
      : quiz.passingScore;

  return (
    <div className="space-y-4">
      {/* 1. INTRO MODE */}
      {mode === "intro" && (
        <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs space-y-5">
          <div className="border-b border-border pb-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary mb-2">
              <Award className="size-3.5" />
              Auto-Graded MCQ Quiz
            </div>
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              {lessonTitle} — Knowledge Check
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              Complete the multiple-choice questions below to verify your understanding.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <FileCheck2 className="size-3.5" /> Questions
              </span>
              <p className="text-base font-bold text-foreground">
                {quiz.questions.length} questions
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <Award className="size-3.5" /> Total Points
              </span>
              <p className="text-base font-bold text-foreground">
                {quiz.totalPoints} pts
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1 col-span-2 sm:col-span-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <Flame className="size-3.5" /> Passing Score
              </span>
              <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                &ge; {quiz.passingScore} pts ({passingPercent}%)
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-xs space-y-2 text-foreground/90">
            <h4 className="font-semibold flex items-center gap-1.5 text-primary">
              <AlertCircle className="size-4" /> Quiz Instructions
            </h4>
            <ul className="list-disc list-inside space-y-1 text-muted-foreground pl-1">
              <li>Answers are automatically graded upon submission.</li>
              <li>
                Scoring at least {quiz.passingScore} pts marks this lesson as completed and unlocks the next lesson.
              </li>
            </ul>
          </div>

          <div className="flex justify-end pt-1">
            <Button onClick={handleStartQuiz} size="lg" className="gap-2 px-6 font-semibold">
              <span>Start Quiz</span>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {/* 2. TAKING MODE */}
      {mode === "taking" && currentQuestion && (
        <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Question {currentIndex + 1} / {quiz.questions.length}
              </span>
              <h3 className="text-xs font-medium text-muted-foreground mt-0.5">
                Select the best answer &bull; {currentQuestion.points} pts
              </h3>
            </div>
            <span className="text-xs text-muted-foreground font-mono">
              {answeredCount}/{quiz.questions.length} answered
            </span>
          </div>

          <div className="space-y-4">
            <p className="text-sm sm:text-base font-semibold text-foreground leading-relaxed whitespace-pre-line">
              {currentQuestion.question}
            </p>

            <div className="space-y-2.5">
              {currentQuestion.options.map((opt, idx) => {
                const isSelected = selectedAnswers[currentQuestion.id] === idx;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectOption(currentQuestion.id, idx)}
                    className={`w-full text-left flex items-center gap-3 rounded-lg border p-3.5 text-xs sm:text-sm transition-all ${
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary"
                        : "border-border bg-background hover:bg-muted/40 text-foreground"
                    }`}
                  >
                    <span
                      className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                        isSelected
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-muted-foreground/40 text-muted-foreground"
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="flex-1">{opt.text}</span>
                    {isSelected && <Check className="size-4 text-primary shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Question Navigator & Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border pt-4">
            <div className="flex flex-wrap gap-1.5">
              {quiz.questions.map((q, idx) => {
                const isAnswered = selectedAnswers[q.id] !== undefined;
                const isCurrent = idx === currentIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    className={`size-7 rounded-md text-xs font-semibold transition-colors ${
                      isCurrent
                        ? "bg-primary text-primary-foreground"
                        : isAnswered
                        ? "bg-primary/20 text-primary"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                disabled={currentIndex === 0 || isSubmitting}
              >
                <ChevronLeft className="size-4" />
                <span>Prev</span>
              </Button>

              {currentIndex < quiz.questions.length - 1 ? (
                <Button
                  size="sm"
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(quiz.questions.length - 1, i + 1))
                  }
                >
                  <span>Next</span>
                  <ChevronRight className="size-4" />
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={handleSubmitQuiz}
                  disabled={isSubmitting || answeredCount === 0}
                  className="gap-1.5"
                >
                  {isSubmitting && <Loader2 className="size-3.5 animate-spin" />}
                  <span>{isSubmitting ? "Submitting..." : "Submit Quiz"}</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. REVIEW MODE */}
      {mode === "review" && latestAttempt && (
        <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs space-y-5">
          <div
            className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              latestAttempt.passed
                ? "border-emerald-500/30 bg-emerald-500/10"
                : "border-amber-500/30 bg-amber-500/10"
            }`}
          >
            <div className="flex items-start gap-3">
              {latestAttempt.passed ? (
                <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="size-6 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <div>
                <h3 className="text-base font-bold text-foreground">
                  {latestAttempt.passed
                    ? "Quiz Passed! Lesson Completed"
                    : "Not Passed Yet — Keep Trying"}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Score:{" "}
                  <strong className="text-foreground">
                    {latestAttempt.score} / {latestAttempt.maxScore} pts
                  </strong>{" "}
                  ({Math.round(latestAttempt.percentage)}%)
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleStartQuiz}
              className="gap-1.5 shrink-0"
            >
              <RotateCcw className="size-3.5" />
              <span>Retake Quiz</span>
            </Button>
          </div>

          <div className="space-y-4">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Detailed Breakdown
            </h4>
            {quiz.questions.map((q, idx) => {
              const result = latestAttempt.answers.find((a) => a.questionId === q.id);
              const isCorrect = result?.isCorrect ?? false;
              const selectedIdx = result?.selectedOptionIndex;
              const correctIdx = result?.correctOptionIndex ?? q.correctOptionIndex;
              const explanation = result?.explanation ?? q.explanation;

              return (
                <div
                  key={q.id}
                  className="rounded-lg border border-border bg-muted/20 p-4 space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold">
                      {isCorrect ? (
                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="size-4" />
                          Question {idx + 1}: Correct
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                          <XCircle className="size-4" />
                          Question {idx + 1}: Incorrect
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-semibold text-foreground">
                      {result?.pointsEarned ?? 0} / {q.points} pts
                    </span>
                  </div>

                  <p className="font-medium text-foreground whitespace-pre-line pl-5">
                    {q.question}
                  </p>

                  <div className="space-y-1.5 pl-5">
                    {q.options.map((opt, optIdx) => {
                      const isChosen = selectedIdx === optIdx;
                      const isRight = correctIdx === optIdx;

                      let optStyle = "border-border bg-background text-foreground";
                      if (isRight) {
                        optStyle =
                          "border-emerald-500/60 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200 font-medium";
                      } else if (isChosen && !isRight) {
                        optStyle =
                          "border-rose-500/60 bg-rose-500/10 text-rose-900 dark:text-rose-200 line-through";
                      }

                      return (
                        <div
                          key={opt.id}
                          className={`flex items-center justify-between rounded-md border p-2.5 ${optStyle}`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-bold">{opt.label}.</span>
                            <span>{opt.text}</span>
                          </div>
                          <div className="shrink-0 flex items-center gap-2 text-[11px]">
                            {isRight && (
                              <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 font-semibold">
                                <Check className="size-3.5" /> Correct
                              </span>
                            )}
                            {isChosen && (
                              <span className="text-muted-foreground italic">
                                (Selected)
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {explanation && (
                    <div className="ml-5 rounded-md border border-primary/20 bg-primary/5 p-3 space-y-1">
                      <div className="font-semibold text-primary flex items-center gap-1.5">
                        <Lightbulb className="size-3.5" />
                        <span>Explanation</span>
                      </div>
                      <p className="text-muted-foreground pl-5 leading-relaxed">
                        {explanation}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {allAttempts.length > 1 && (
            <div className="border-t border-border pt-4 space-y-2">
              <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Attempt History ({allAttempts.length})
              </h4>
              <div className="space-y-1.5">
                {allAttempts.map((att, i) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 p-2 text-xs"
                  >
                    <span className="font-medium text-foreground">
                      Attempt {allAttempts.length - i}:{" "}
                      <span
                        className={
                          att.passed
                            ? "text-emerald-600 dark:text-emerald-400 font-bold"
                            : "text-amber-600 dark:text-amber-400 font-bold"
                        }
                      >
                        {att.score}/{att.maxScore} pts ({Math.round(att.percentage)}%) &bull;{" "}
                        {att.passed ? "Passed" : "Failed"}
                      </span>
                    </span>
                    <span className="text-muted-foreground text-[11px]">
                      {new Date(att.submittedAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState, useEffect, useRef } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Award,
  RotateCcw,
  Code2,
  Terminal,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  HelpCircle,
  Lightbulb,
  Check,
  Flame,
  FileCheck2,
  Play,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { mockDb } from "@/lib/db/mock-db";
import { CURRENT_USER } from "@/lib/db/mock-data";
import { Quiz, QuizAttempt, QuizQuestion } from "@/lib/db/schema";
import { assessmentsApi, type LiveAssessmentItem, type LivePrecheckResult } from "@/lib/api";
import { smartPoll } from "@/lib/api/smart-poll";
import { useOptionalAuth } from "@/lib/auth-context";

function mapLiveItemsToQuestions(assessmentId: string, items: LiveAssessmentItem[]): QuizQuestion[] {
  return items.map((item) => ({
    id: item.id,
    quiz_id: assessmentId,
    prompt: item.prompt,
    type: (item.type === "programming"
      ? "programming"
      : item.type === "mcq" && item.mcqPayload?.mcqType === "multiple"
      ? "multiple_choice"
      : "single_choice") as QuizQuestion["type"],
    points: item.points,
    options:
      item.mcqPayload?.options?.map((opt) => ({
        id: opt.id,
        text: opt.text,
        is_correct: false,
      })) || [],
    programming_payload:
      item.type === "programming"
        ? {
            language: item.programmingPayload?.language || "python",
            starter_code: item.programmingPayload?.starterCode || "",
            sample_test_cases: item.programmingPayload?.sampleTestCases || [],
            limits: item.programmingPayload?.limits,
          }
        : undefined,
  }));
}

interface LessonQuizCardProps {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  onQuizCompleted?: (passed: boolean) => void;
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
  courseId,
  lessonId,
  lessonTitle,
  onQuizCompleted,
}: LessonQuizCardProps) {
  const authContext = useOptionalAuth();
  const authUser = authContext?.user ?? null;
  const activeLearnerId = authUser?.id || CURRENT_USER.id;
  const activeLearnerName = authUser?.fullName || CURRENT_USER.name;
  const activeLearnerEmail = authUser?.email || CURRENT_USER.email;
  const [quiz, setQuiz] = useState<Quiz | undefined>(() =>
    mockDb.getQuizByLessonId(courseId, lessonId)
  );
  const [liveAssessment, setLiveAssessment] = useState<{
    id: string;
    title: string;
    description?: string;
    timeLimitSec?: number;
    maxAttempts?: number;
    createdAt?: string;
  } | null>(null);
  const [liveAttemptId, setLiveAttemptId] = useState<string | null>(null);
  const [hasActiveAttempt, setHasActiveAttempt] = useState<boolean>(false);
  const [isLiveM3, setIsLiveM3] = useState<boolean>(false);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string[]>>({});
  const [codeAnswers, setCodeAnswers] = useState<Record<string, string>>({});
  const [precheckResults, setPrecheckResults] = useState<Record<string, LivePrecheckResult>>({});
  const [precheckRunningId, setPrecheckRunningId] = useState<string | null>(null);
  const [precheckErrors, setPrecheckErrors] = useState<Record<string, string>>({});
  const pollAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      pollAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    assessmentsApi
      .getByCourse(courseId)
      .then(async (live) => {
        if (!active || !live) return;
        const detail = (await assessmentsApi.getAssessment(live.id)) || live;
        if (!active) return;
        setLiveAssessment(detail);
        setIsLiveM3(true);
        const mappedQuestions = mapLiveItemsToQuestions(detail.id, detail.items ?? []);
        const starterMap: Record<string, string> = {};
        for (const q of mappedQuestions) {
          if (q.type === "programming" && q.programming_payload?.starter_code) {
            starterMap[q.id] = q.programming_payload.starter_code;
          }
        }
        if (Object.keys(starterMap).length > 0) {
          setCodeAnswers((prev) => ({ ...starterMap, ...prev }));
        }
        setQuiz({
          id: detail.id,
          course_id: courseId,
          lesson_id: lessonId,
          title: detail.title,
          description: detail.description || "Automated course assessment.",
          time_limit_minutes: Math.round((detail.timeLimitSec || 3600) / 60),
          passing_score_percentage: 70,
          max_attempts: detail.maxAttempts || 3,
          created_at: detail.createdAt || new Date().toISOString(),
          questions: mappedQuestions,
        });
        if (typeof assessmentsApi.getActiveAttempt === "function") {
          const existing = await assessmentsApi.getActiveAttempt(detail.id).catch(() => null);
          if (active && existing?.attempt && existing.attempt.status === "in_progress") {
            setLiveAttemptId(existing.attempt.id);
            setHasActiveAttempt(true);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [courseId, lessonId]);

  const [allAttempts, setAllAttempts] = useState<QuizAttempt[]>(() => {
    const foundQuiz = mockDb.getQuizByLessonId(courseId, lessonId);
    return foundQuiz ? mockDb.getQuizAttempts(foundQuiz.id, CURRENT_USER.id) : [];
  });
  const [latestAttempt, setLatestAttempt] = useState<QuizAttempt | undefined>(
    () => {
      const foundQuiz = mockDb.getQuizByLessonId(courseId, lessonId);
      const attempts = foundQuiz
        ? mockDb.getQuizAttempts(foundQuiz.id, CURRENT_USER.id)
        : [];
      return attempts[0];
    }
  );
  const [mode, setMode] = useState<"intro" | "taking" | "review">(() => {
    const foundQuiz = mockDb.getQuizByLessonId(courseId, lessonId);
    const attempts = foundQuiz
      ? mockDb.getQuizAttempts(foundQuiz.id, CURRENT_USER.id)
      : [];
    return attempts[0] ? "review" : "intro";
  });

  // Taking state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState<number>(0);
  const [timeSpent, setTimeSpent] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshingResult, setIsRefreshingResult] = useState(false);
  const [isStillGrading, setIsStillGrading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [attemptLimitReached, setAttemptLimitReached] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const draftKey = (attemptId: string) => `lurnkode_quiz_draft_${attemptId}`;

  const loadDraftAnswers = (attemptId: string): Record<string, string[]> => {
    if (typeof window === "undefined") return {};
    try {
      const raw = window.sessionStorage.getItem(draftKey(attemptId));
      return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    } catch {
      return {};
    }
  };

  const saveDraftAnswers = (attemptId: string, answers: Record<string, string[]>) => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(draftKey(attemptId), JSON.stringify(answers));
    } catch {}
  };

  const clearDraftAnswers = (attemptId: string) => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.removeItem(draftKey(attemptId));
    } catch {}
  };

  const handleSubmitQuiz = async () => {
    if (!quiz) return;
    if (timerRef.current) clearInterval(timerRef.current);

    setQuizError(null);
    setIsSubmitting(true);

    if (liveAttemptId || isLiveM3) {
      try {
        if (!liveAttemptId) {
          throw new Error("No active assessment attempt found. Please start or resume the quiz again.");
        }
        let earnedScore = 0;
        let totalMaxScore = 0;
        const feedbackByItem = new Map<string, QuizAttempt["feedback"][number]>();
        let hasCodeSubmission = false;

        for (const q of quiz.questions) {
          totalMaxScore += q.points;
          if (q.type === "programming") {
            const userCode = codeAnswers[q.id] ?? q.programming_payload?.starter_code ?? "";
            if (userCode.trim()) {
              hasCodeSubmission = true;
              try {
                const codeSub = await assessmentsApi.submitCode(
                  liveAttemptId,
                  q.id,
                  q.programming_payload?.language || "python",
                  userCode
                );
                feedbackByItem.set(q.id, {
                  question_id: q.id,
                  is_correct: false,
                  user_answers: [userCode],
                  correct_answers: ["AC"],
                  points_earned: 0,
                  max_points: q.points,
                  explanation: `Submitted to M6 Sandbox (Job: ${codeSub.judgeJobId || codeSub.id}, Status: ${codeSub.status})`,
                });
              } catch (err) {
                const statusCode =
                  typeof err === "object" && err !== null && "statusCode" in err
                    ? (err as { statusCode?: number }).statusCode
                    : undefined;
                const msg = err instanceof Error ? err.message : String(err);
                if (
                  statusCode === 0 ||
                  (typeof statusCode === "number" && statusCode >= 500) ||
                  /unavailable/i.test(msg)
                ) {
                  // Do NOT finish the attempt on transient judge/service outages so the learner keeps their attempt.
                  throw new Error(
                    msg || "The code judge service is temporarily unavailable. Your attempt is still open—please try submitting again shortly."
                  );
                }
                console.warn("Code submission error:", err);
                feedbackByItem.set(q.id, {
                  question_id: q.id,
                  is_correct: false,
                  user_answers: [userCode],
                  correct_answers: ["AC"],
                  points_earned: 0,
                  max_points: q.points,
                  explanation: `Code submission failed: ${msg}`,
                });
              }
            }
          } else {
            const selected = selectedAnswers[q.id] || [];
            if (selected.length > 0) {
              try {
                const mcqRes = await assessmentsApi.submitMcq(liveAttemptId, q.id, selected);
                const pts = mcqRes.pointsAwarded ?? mcqRes.score ?? 0;
                const maxPts = mcqRes.maxScore ?? q.points;
                const correct =
                  mcqRes.isCorrect ??
                  (mcqRes.status ? mcqRes.status === "correct" : pts >= maxPts && maxPts > 0);
                const partial = !correct && pts > 0 && pts < maxPts;
                earnedScore += pts;
                feedbackByItem.set(q.id, {
                  question_id: q.id,
                  is_correct: correct,
                  user_answers: selected,
                  correct_answers: correct ? selected : [],
                  points_earned: pts,
                  max_points: maxPts,
                  explanation: `Graded (${correct ? "Correct" : partial ? "Partially Correct" : "Incorrect"}: ${pts}/${maxPts})`,
                });
              } catch (err) {
                console.warn("Item submit error:", err);
              }
            }
          }
        }

        let finishRes = await assessmentsApi.finishAttempt(liveAttemptId);
        clearDraftAnswers(liveAttemptId);
        setHasActiveAttempt(false);

        // Smart-poll M3 DB until M6 Judge callback completes asynchronous grading:
        // - Reads only from M3 DB (never proxies to M6)
        // - Adaptive interval: 2000ms for first 15s, then 4000ms up to 60s
        // - Visibility-aware: pauses when tab is hidden, polls immediately on tab return
        // - Resilient: backs off on 429/5xx/network errors without failing the attempt
        let attemptDetail: Awaited<ReturnType<typeof assessmentsApi.getAttempt>> | null = null;
        if (hasCodeSubmission || finishRes.status === "grading") {
          pollAbortRef.current?.abort();
          const controller = new AbortController();
          pollAbortRef.current = controller;

          attemptDetail = await smartPoll({
            fetchFn: () => assessmentsApi.getAttempt(liveAttemptId),
            isDone: (detail) => {
              const subs = detail.codeSubmissions ?? detail.submissions ?? [];
              const anyPending = subs.some((s) => {
                const v = s.finalStatus || s.status;
                return v === "queued" || v === "grading" || v === "running";
              });
              return (
                (detail.attempt.status === "completed" ||
                  detail.attempt.status === "failed") &&
                !anyPending
              );
            },
            maxWindowMs: 60_000,
            initialIntervalMs: 2000,
            fastWindowMs: 15_000,
            slowIntervalMs: 4000,
            maxErrorBackoffMs: 8000,
            signal: controller.signal,
          });

          if (attemptDetail?.attempt) {
            const subs = attemptDetail.codeSubmissions ?? attemptDetail.submissions ?? [];
            const anyPending = subs.some((s) => {
              const v = s.finalStatus || s.status;
              return v === "queued" || v === "grading" || v === "running";
            });
            if (
              (attemptDetail.attempt.status === "completed" ||
                attemptDetail.attempt.status === "failed") &&
              !anyPending
            ) {
              finishRes = attemptDetail.attempt;
            }
          }
        }

        // Merge real M6 verdicts from attemptDetail.codeSubmissions (or submissions)
        const liveCodeSubs = attemptDetail?.codeSubmissions ?? attemptDetail?.submissions ?? [];
        let pendingGrading =
          finishRes.status === "grading" || (hasCodeSubmission && !attemptDetail);
        if (liveCodeSubs.length > 0) {
          for (const sub of liveCodeSubs) {
            const q = quiz.questions.find((item) => item.id === sub.itemId);
            const verdict = sub.finalStatus || sub.status;
            const isPending = verdict === "queued" || verdict === "grading" || verdict === "running";
            if (isPending) pendingGrading = true;
            const pts = sub.score ?? 0;
            const maxPts = sub.maxScore ?? q?.points ?? 0;
            const timeSuffix = typeof sub.executionMs === "number" && sub.executionMs > 0 ? ` • ${sub.executionMs}ms` : "";
            feedbackByItem.set(sub.itemId, {
              question_id: sub.itemId,
              is_correct: !isPending && (verdict === "AC" || (maxPts > 0 && pts >= maxPts)),
              user_answers: [codeAnswers[sub.itemId] ?? ""],
              correct_answers: ["AC"],
              points_earned: pts,
              max_points: maxPts,
              explanation: isPending
                ? `Still grading... (Status: ${verdict})`
                : `Judge Verdict: ${verdict} (${pts}/${maxPts} pts)${timeSuffix}${sub.error ? ` — ${sub.error}` : ""}`,
              compile_message: sub.compileMessage ?? null,
              test_results: sub.testResults ?? [],
            });
          }
        }
        setIsStillGrading(pendingGrading);

        const feedbackList = quiz.questions
          .map((q) => feedbackByItem.get(q.id))
          .filter((f): f is QuizAttempt["feedback"][number] => Boolean(f));
        const finalScore = typeof finishRes.score === "number" ? finishRes.score : earnedScore;
        const finalMax = finishRes.maxScore || totalMaxScore || 1;
        const percentage = Math.round((finalScore / finalMax) * 100);
        const passed = percentage >= quiz.passing_score_percentage;

        const liveAttempt: QuizAttempt = {
          id: liveAttemptId,
          quiz_id: quiz.id,
          learner_id: activeLearnerId,
          learner_name: activeLearnerName,
          learner_email: activeLearnerEmail,
          answers: selectedAnswers,
          score: finalScore,
          max_score: finalMax,
          percentage,
          passed,
          time_spent_seconds: timeSpent,
          submitted_at: finishRes.completedAt || new Date().toISOString(),
          feedback: feedbackList,
        };

        setLatestAttempt(liveAttempt);
        setAllAttempts((prev) => [liveAttempt, ...prev]);
        setMode("review");
        setIsSubmitting(false);

        if (passed) {
          onQuizCompleted?.(true);
        }
        return;
      } catch (err) {
        console.warn("[LessonQuizCard] Live submission failed:", err);
        setQuizError(
          err instanceof Error
            ? err.message
            : "Could not submit your assessment. Please try again."
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setTimeout(() => {
      const attempt = mockDb.submitQuizAttempt(
        CURRENT_USER.id,
        quiz.id,
        selectedAnswers,
        timeSpent
      );

      setLatestAttempt(attempt);
      setAllAttempts((prev) => [attempt, ...prev]);
      setMode("review");
      setIsSubmitting(false);

      if (attempt.passed) {
        onQuizCompleted?.(true);
      }
    }, 400);
  };

  const submitRef = useRef(handleSubmitQuiz);
  useEffect(() => {
    submitRef.current = handleSubmitQuiz;
  });

  // Timer countdown handler
  useEffect(() => {
    if (mode === "taking" && quiz && quiz.time_limit_minutes > 0) {
      timerRef.current = setInterval(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            clearInterval(timerRef.current!);
            submitRef.current();
            return 0;
          }
          return prev - 1;
        });
        setTimeSpent((prev) => prev + 1);
      }, 1000);

      return () => {
        if (timerRef.current) clearInterval(timerRef.current);
      };
    }
  }, [mode, quiz]);

  const handleRefreshResult = async () => {
    if (!liveAttemptId || !quiz || !latestAttempt) return;
    setIsRefreshingResult(true);
    setQuizError(null);
    try {
      const attemptDetail = await assessmentsApi.getAttempt(liveAttemptId);
      const liveCodeSubs = attemptDetail.codeSubmissions ?? attemptDetail.submissions ?? [];
      let pendingGrading = attemptDetail.attempt.status === "grading";

      const updatedFeedback = latestAttempt.feedback.map((f) => {
        const sub = liveCodeSubs.find((s) => s.itemId === f.question_id);
        if (!sub) return f;
        const verdict = sub.finalStatus || sub.status;
        const isPending = verdict === "queued" || verdict === "grading" || verdict === "running";
        if (isPending) pendingGrading = true;
        const pts = sub.score ?? 0;
        const maxPts = sub.maxScore ?? f.max_points;
        const timeSuffix = typeof sub.executionMs === "number" && sub.executionMs > 0 ? ` • ${sub.executionMs}ms` : "";
        return {
          ...f,
          is_correct: !isPending && (verdict === "AC" || (maxPts > 0 && pts >= maxPts)),
          points_earned: pts,
          max_points: maxPts,
          explanation: isPending
            ? `Still grading... (Status: ${verdict})`
            : `M6 Judge Verdict: ${verdict} (${pts}/${maxPts} pts)${timeSuffix}${sub.error ? ` — ${sub.error}` : ""}`,
          compile_message: sub.compileMessage ?? null,
          test_results: sub.testResults ?? [],
        };
      });

      const finalScore = typeof attemptDetail.attempt.score === "number" ? attemptDetail.attempt.score : latestAttempt.score;
      const finalMax = attemptDetail.attempt.maxScore || latestAttempt.max_score || 1;
      const percentage = Math.round((finalScore / finalMax) * 100);
      const passed = !pendingGrading && percentage >= quiz.passing_score_percentage;

      const refreshed: QuizAttempt = {
        ...latestAttempt,
        score: finalScore,
        max_score: finalMax,
        percentage,
        passed,
        feedback: updatedFeedback,
      };
      setLatestAttempt(refreshed);
      setAllAttempts((prev) => [refreshed, ...prev.slice(1)]);
      setIsStillGrading(pendingGrading);
      if (passed) onQuizCompleted?.(true);
    } catch (err) {
      setQuizError(err instanceof Error ? err.message : "Could not refresh grading result.");
    } finally {
      setIsRefreshingResult(false);
    }
  };

  const handleStartQuiz = async () => {
    setQuizError(null);
    setIsStillGrading(false);
    let resumedAttemptId: string | null = null;
    let computedRemaining: number | null = null;
    let computedSpent = 0;

    if (liveAssessment) {
      try {
        setIsSubmitting(true);
        const res = await assessmentsApi.startAttempt(liveAssessment.id);
        if (res && res.attempt) {
          resumedAttemptId = res.attempt.id;
          setLiveAttemptId(res.attempt.id);
          setIsLiveM3(true);
          const limitSec =
            liveAssessment.timeLimitSec ??
            (quiz ? quiz.time_limit_minutes * 60 : 0);
          const startedMs = res.attempt.startedAt
            ? Date.parse(res.attempt.startedAt)
            : Date.now();
          const elapsedSec = Number.isFinite(startedMs)
            ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
            : 0;
          computedRemaining = limitSec > 0 ? Math.max(0, limitSec - elapsedSec) : 0;
          computedSpent = elapsedSec;
          if (res.items && res.items.length > 0) {
            setQuiz((prev) => ({
              ...(prev || {
                id: liveAssessment.id,
                course_id: courseId,
                title: liveAssessment.title,
                description: liveAssessment.description || "",
                time_limit_minutes: Math.round((liveAssessment.timeLimitSec || 3600) / 60),
                passing_score_percentage: 70,
                max_attempts: 3,
                created_at: new Date().toISOString(),
              }),
              questions: res.items.map((item) => ({
                id: item.id,
                quiz_id: liveAssessment.id,
                prompt: item.prompt,
                type:
                  item.type === "programming"
                    ? "programming"
                    : item.type === "mcq" && item.mcqPayload?.mcqType === "multiple"
                    ? "multiple_choice"
                    : "single_choice",
                points: item.points,
                options: item.mcqPayload?.options?.map((opt) => ({
                  id: opt.id,
                  text: opt.text,
                  is_correct: false,
                })) || [],
                programming_payload: item.type === "programming" ? {
                  language: item.programmingPayload?.language || "python",
                  starter_code: item.programmingPayload?.starterCode || "",
                  sample_test_cases: item.programmingPayload?.sampleTestCases || [],
                  limits: item.programmingPayload?.limits,
                } : undefined,
              })),
            }));
          }
        }
      } catch (err) {
        console.warn("[LessonQuizCard] Start live attempt failed:", err);
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? (err as { statusCode?: number }).statusCode
            : undefined;
        const msg = err instanceof Error ? err.message : "Could not start the assessment. Please try again.";
        if (statusCode === 409 || /attempt limit|ATTEMPT_LIMIT_REACHED/i.test(msg)) {
          setAttemptLimitReached(true);
          setQuizError(
            msg && msg !== "Request failed"
              ? msg
              : "Maximum attempt limit reached for this assessment."
          );
        } else {
          setQuizError(msg);
        }
        return;
      } finally {
        setIsSubmitting(false);
      }
    }

    if (!quiz) return;
    const restoredAnswers = resumedAttemptId ? loadDraftAnswers(resumedAttemptId) : {};
    setSelectedAnswers(restoredAnswers);
    setCurrentIndex(0);
    setTimeRemaining(computedRemaining !== null ? computedRemaining : quiz.time_limit_minutes * 60);
    setTimeSpent(computedSpent);
    setMode("taking");
  };

  const handleSelectOption = (question: QuizQuestion, optionId: string) => {
    const currentSelected = selectedAnswers[question.id] || [];
    let nextAnswers: Record<string, string[]>;

    if (question.type === "single_choice") {
      nextAnswers = {
        ...selectedAnswers,
        [question.id]: [optionId],
      };
    } else {
      // multiple choice
      if (currentSelected.includes(optionId)) {
        nextAnswers = {
          ...selectedAnswers,
          [question.id]: currentSelected.filter((id) => id !== optionId),
        };
      } else {
        nextAnswers = {
          ...selectedAnswers,
          [question.id]: [...currentSelected, optionId],
        };
      }
    }
    setSelectedAnswers(nextAnswers);
    if (liveAttemptId) {
      saveDraftAnswers(liveAttemptId, nextAnswers);
    }
  };

  const handleRunPrecheck = async (question: QuizQuestion) => {
    if (!liveAttemptId || !question.programming_payload) return;
    const code = codeAnswers[question.id] ?? question.programming_payload.starter_code ?? "";
    if (!code.trim()) {
      setPrecheckErrors((prev) => ({ ...prev, [question.id]: "Please write some code before running sample tests." }));
      return;
    }

    setPrecheckRunningId(question.id);
    setPrecheckErrors((prev) => {
      const next = { ...prev };
      delete next[question.id];
      return next;
    });

    try {
      const started = await assessmentsApi.runPrecheck(
        liveAttemptId,
        question.id,
        question.programming_payload.language || "python",
        code
      );
      setPrecheckResults((prev) => ({ ...prev, [question.id]: started }));

      if (started.status === "queued") {
        const finalRes = await smartPoll({
          fetchFn: () => assessmentsApi.getPrecheck(liveAttemptId, started.precheckId),
          isDone: (r) => r.status === "completed" || r.status === "failed",
          maxWindowMs: 45_000,
          initialIntervalMs: 1500,
          fastWindowMs: 15_000,
          slowIntervalMs: 3000,
          maxErrorBackoffMs: 6000,
        });
        if (finalRes) {
          setPrecheckResults((prev) => ({ ...prev, [question.id]: finalRes }));
        }
      }
    } catch (err) {
      setPrecheckErrors((prev) => ({
        ...prev,
        [question.id]: err instanceof Error ? err.message : "Could not run sample pre-check.",
      }));
    } finally {
      setPrecheckRunningId(null);
    }
  };

  // Helper format time mm:ss
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (!quiz) {
    return (
      <div className="rounded-xl border bg-card p-6 text-center space-y-3">
        <HelpCircle className="h-10 w-10 text-muted-foreground mx-auto" />
        <h3 className="text-base font-semibold text-foreground">
          No quiz available for this lesson
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          The instructor has not configured an automated quiz for lesson &quot;{lessonTitle}&quot;.
          You can submit an assignment or check back later when updated.
        </p>
      </div>
    );
  }

  const isQuestionAnswered = (q: QuizQuestion) =>
    q.type === "programming"
      ? (codeAnswers[q.id] ?? "").trim().length > 0
      : (selectedAnswers[q.id] || []).length > 0;
  const answeredCount = quiz.questions.filter(isQuestionAnswered).length;
  const currentQuestion = quiz.questions[currentIndex];

  return (
    <div className="space-y-4">
      {quizError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
        >
          {quizError}
        </div>
      )}
      {/* ======================================================== */}
      {/* 1. INTRO MODE */}
      {/* ======================================================== */}
      {mode === "intro" && (
        <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-5">
          <div className="border-b pb-4">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary">
                <Award className="h-3.5 w-3.5" />
                Auto-Graded Quiz
              </div>
              {isLiveM3 && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Assessment
                </div>
              )}
            </div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {quiz.title}
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {quiz.description}
            </p>
          </div>

          {/* Quiz Metadata Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <FileCheck2 className="h-3.5 w-3.5" /> Questions
              </span>
              <p className="text-base font-bold text-foreground">
                {quiz.questions.length} questions
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <Clock className="h-3.5 w-3.5" /> Time Limit
              </span>
              <p className="text-base font-bold text-foreground">
                {quiz.time_limit_minutes > 0 ? `${quiz.time_limit_minutes} min` : "No limit"}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <Flame className="h-3.5 w-3.5" /> Passing Score
              </span>
              <p className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                &ge; {quiz.passing_score_percentage}%
              </p>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
              <span className="text-muted-foreground flex items-center gap-1 text-[11px]">
                <RotateCcw className="h-3.5 w-3.5" /> Max Attempts
              </span>
              <p className="text-base font-bold text-foreground">
                {quiz.max_attempts > 0 ? `${quiz.max_attempts} max` : "Unlimited"}
              </p>
            </div>
          </div>

          {/* Instructions Alert */}
          <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 text-xs space-y-2 text-foreground/90">
            <h4 className="font-semibold flex items-center gap-1.5 text-primary">
              <AlertCircle className="h-4 w-4" /> Quiz Instructions:
            </h4>
            <ul className="list-disc list-inside space-y-1 text-muted-foreground pl-1">
              <li>Your answers will be automatically graded as soon as you submit.</li>
              <li>Multiple-choice questions award partial credit when you select a subset of correct answers with no incorrect selections.</li>
              <li>Scoring {quiz.passing_score_percentage}% or higher marks the lesson completed.</li>
            </ul>
          </div>

          {/* Action button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
            {hasActiveAttempt ? (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400">
                You have an in-progress attempt — your remaining timer and saved answers will be restored.
              </p>
            ) : (
              <span />
            )}
            <Button
              onClick={handleStartQuiz}
              size="lg"
              className="gap-2 px-6 font-semibold"
            >
              <span>{hasActiveAttempt ? "Resume Quiz" : "Start Quiz"}</span>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. TAKING TEST MODE */}
      {/* ======================================================== */}
      {mode === "taking" && currentQuestion && (
        <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-5">
          {/* Top Bar: Progress & Countdown Timer */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3.5">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Question {currentIndex + 1} / {quiz.questions.length}
              </span>
              <h3 className="text-sm font-medium text-muted-foreground mt-0.5">
                {currentQuestion.type === "programming"
                  ? `Programming Challenge (${(currentQuestion.programming_payload?.language || "python").toUpperCase()})`
                  : currentQuestion.type === "single_choice"
                  ? "Select single best answer"
                  : "Select all that apply"}
                {" "}&bull; {currentQuestion.points} pts
              </h3>
            </div>

            {/* Countdown timer pill */}
            {quiz.time_limit_minutes > 0 && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold font-mono transition-colors ${
                  timeRemaining < 120
                    ? "bg-rose-100 text-rose-700 animate-pulse dark:bg-rose-950 dark:text-rose-300"
                    : "bg-muted text-foreground"
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{formatTime(timeRemaining)}</span>
              </div>
            )}
          </div>

          {/* Question Navigator Pills */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {quiz.questions.map((q, idx) => {
              const isAnswered = isQuestionAnswered(q);
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIndex(idx)}
                  className={`h-8 w-8 rounded-lg text-xs font-bold transition-all relative ${
                    isCurrent
                      ? "ring-2 ring-primary ring-offset-2 bg-primary text-primary-foreground"
                      : isAnswered
                      ? "bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:border-emerald-700"
                      : "bg-muted text-muted-foreground hover:bg-accent hover:text-foreground"
                  }`}
                >
                  {idx + 1}
                  {isAnswered && !isCurrent && (
                    <span className="absolute -top-1 -right-1 flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Question Prompt */}
          <div className="rounded-lg border bg-background/50 p-4 space-y-3">
            <p className="text-sm sm:text-base font-medium text-foreground leading-relaxed whitespace-pre-line">
              {currentQuestion.prompt}
            </p>
          </div>

          {/* Question Body: Programming vs MCQ */}
          {currentQuestion.type === "programming" ? (
            <div className="space-y-4">
              {/* Language & Limits Pill */}
              <div className="flex items-center justify-between text-xs bg-muted/40 rounded-lg p-2.5 border">
                <div className="flex items-center gap-2">
                  <span className="font-semibold px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-mono flex items-center gap-1">
                    <Code2 className="h-3.5 w-3.5" />
                    <span>{currentQuestion.programming_payload?.language || "python"}</span>
                  </span>
                  <span className="text-muted-foreground text-[11px]">
                    Limits: {currentQuestion.programming_payload?.limits?.timeoutMs || 3000}ms &bull; {currentQuestion.programming_payload?.limits?.memoryMb || 128}MB RAM
                  </span>
                </div>
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <Terminal className="h-3 w-3" /> Automated Code Judge
                </span>
              </div>

              {/* Code Editor Box */}
              <div className="rounded-xl border border-zinc-800 overflow-hidden bg-zinc-950 shadow-inner">
                <div className="flex items-center justify-between bg-zinc-900 px-3 py-1.5 border-b border-zinc-800 text-[11px] text-zinc-400 font-mono">
                  <span>{currentQuestion.programming_payload?.language === "cpp" ? "solution.cpp" : "solution.py"}</span>
                  <div className="flex items-center gap-2">
                    {isLiveM3 && liveAttemptId && (
                      <button
                        type="button"
                        onClick={() => handleRunPrecheck(currentQuestion)}
                        disabled={precheckRunningId === currentQuestion.id}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600/90 hover:bg-emerald-500 disabled:opacity-50 px-2.5 py-1 text-[11px] font-sans font-semibold text-white transition-colors cursor-pointer"
                      >
                        {precheckRunningId === currentQuestion.id ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Running...</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Run Sample Tests</span>
                          </>
                        )}
                      </button>
                    )}
                    <span className="text-emerald-400 font-medium hidden sm:inline">Editable Code</span>
                  </div>
                </div>
                <textarea
                  value={codeAnswers[currentQuestion.id] ?? currentQuestion.programming_payload?.starter_code ?? ""}
                  onChange={(e) => setCodeAnswers({ ...codeAnswers, [currentQuestion.id]: e.target.value })}
                  rows={8}
                  spellCheck={false}
                  className="w-full bg-transparent p-3 text-xs sm:text-sm font-mono text-emerald-400 focus:outline-none resize-y selection:bg-emerald-900/50"
                  placeholder={
                    currentQuestion.programming_payload?.language === "cpp"
                      ? "// Write your C++ solution here..."
                      : "# Write your Python solution here..."
                  }
                />
              </div>

              {/* Inline Sample Pre-Check Output */}
              {precheckErrors[currentQuestion.id] && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                >
                  {precheckErrors[currentQuestion.id]}
                </div>
              )}
              {precheckResults[currentQuestion.id] && (() => {
                const pre = precheckResults[currentQuestion.id];
                const isPreAc = pre.status === "completed" && pre.verdict === "AC";
                const isPreQueued = pre.status === "queued";
                return (
                  <div
                    className={`rounded-lg border p-3 space-y-2 text-xs ${
                      isPreQueued
                        ? "border-amber-300 bg-amber-50/40 dark:border-amber-800/60 dark:bg-amber-950/20"
                        : isPreAc
                        ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-800/60 dark:bg-emerald-950/20"
                        : "border-rose-300 bg-rose-50/40 dark:border-rose-800/60 dark:bg-rose-950/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <span
                        className={
                          isPreQueued
                            ? "text-amber-700 dark:text-amber-300"
                            : isPreAc
                            ? "text-emerald-700 dark:text-emerald-300"
                            : "text-rose-700 dark:text-rose-300"
                        }
                      >
                        {isPreQueued
                          ? "⏳ Running sample tests..."
                          : pre.verdict === "CE"
                          ? "✗ Sample Pre-Check: Compilation Error (CE)"
                          : isPreAc
                          ? `✓ Sample Pre-Check Passed (${pre.passedTests}/${pre.totalTests} sample tests)${pre.executionMs != null ? ` • ${pre.executionMs}ms` : ""}`
                          : `✗ Sample Pre-Check: ${pre.verdict || "Failed"} (${pre.passedTests}/${pre.totalTests} passed)`}
                      </span>
                      <span className="text-[10px] font-normal text-muted-foreground">
                        Public sample tests only
                      </span>
                    </div>

                    {pre.compileMessage && (
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                          Compiler Output:
                        </div>
                        <pre className="rounded bg-zinc-950 p-2.5 text-[11px] font-mono text-rose-300 overflow-x-auto whitespace-pre-wrap">
                          {pre.compileMessage}
                        </pre>
                      </div>
                    )}

                    {pre.testResults.length > 0 && !pre.compileMessage && (
                      <div className="space-y-1.5">
                        {pre.testResults.map((tc, tIdx) => (
                          <div
                            key={tc.testCaseId || tIdx}
                            className="rounded border bg-background/80 p-2 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div>
                                <span className="text-muted-foreground">Sample #{tIdx + 1} Input:</span>{" "}
                                <code>{tc.input.trim()}</code>
                              </div>
                              <div>
                                <span className="text-emerald-600 dark:text-emerald-400">Expected:</span>{" "}
                                <code>{tc.expectedOutput.trim()}</code>
                                {" · "}
                                <span className="text-foreground">Actual:</span>{" "}
                                <code>{(tc.actualOutput ?? "").trim() || "(empty)"}</code>
                              </div>
                            </div>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                tc.status === "AC"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              }`}
                            >
                              {tc.status} ({tc.executionMs}ms)
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Sample Test Cases */}
              {currentQuestion.programming_payload?.sample_test_cases && currentQuestion.programming_payload.sample_test_cases.length > 0 && (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-foreground">Sample Test Cases:</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {currentQuestion.programming_payload.sample_test_cases.map((tc, idx) => (
                      <div key={tc.id || idx} className="rounded-lg border bg-muted/30 p-2.5 text-xs font-mono space-y-1">
                        <div className="text-muted-foreground text-[11px]">Test Case {idx + 1}:</div>
                        <div><strong className="text-foreground">Input:</strong> <code>{tc.input}</code></div>
                        <div><strong className="text-emerald-600 dark:text-emerald-400">Expected:</strong> <code>{tc.expectedOutput}</code></div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {currentQuestion.options.map((opt, optIdx) => {
                const isChecked = (selectedAnswers[currentQuestion.id] || []).includes(opt.id);
                const letter = String.fromCharCode(65 + optIdx);

                return (
                  <div
                    key={opt.id}
                    onClick={() => handleSelectOption(currentQuestion, opt.id)}
                    className={`flex items-start gap-3 rounded-lg border p-3.5 text-xs sm:text-sm cursor-pointer transition-all ${
                      isChecked
                        ? "border-primary bg-primary/5 shadow-xs"
                        : "border-border hover:border-muted-foreground/40 hover:bg-muted/20"
                    }`}
                  >
                    <div
                      className={`h-5 w-5 rounded shrink-0 flex items-center justify-center font-bold text-xs mt-0.5 transition-colors ${
                        currentQuestion.type === "single_choice" ? "rounded-full" : "rounded-md"
                      } ${
                        isChecked
                          ? "bg-primary text-primary-foreground"
                          : "border border-muted-foreground/40 text-muted-foreground"
                      }`}
                    >
                      {isChecked ? <Check className="h-3 w-3 stroke-[3]" /> : letter}
                    </div>

                    <div className="flex-1 text-foreground leading-relaxed">
                      <span className="font-semibold mr-1.5">{letter}.</span>
                      {opt.text}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Navigation & Submit Bar */}
          <div className="flex items-center justify-between border-t pt-4">
            <Button
              variant="outline"
              size="sm"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex(currentIndex - 1)}
              className="gap-1 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </Button>

            <span className="text-xs text-muted-foreground">
              Answered: <strong className="text-foreground">{answeredCount}</strong> / {quiz.questions.length}
            </span>

            {currentIndex < quiz.questions.length - 1 ? (
              <Button
                size="sm"
                onClick={() => setCurrentIndex(currentIndex + 1)}
                className="gap-1 text-xs"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={handleSubmitQuiz}
                disabled={isSubmitting}
                className="gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                {isSubmitting ? "Grading..." : "Submit Quiz"}
              </Button>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. REVIEW & AUTO-GRADED FEEDBACK MODE */}
      {/* ======================================================== */}
      {mode === "review" && latestAttempt && (
        <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-6">
          {/* Top Score Banner */}
          <div
            className={`rounded-xl border p-5 text-center space-y-2.5 transition-all ${
              latestAttempt.passed
                ? "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/60 dark:bg-emerald-950/40"
                : "border-amber-200 bg-amber-50/80 dark:border-amber-900/60 dark:bg-amber-950/40"
            }`}
          >
            <div className="inline-flex items-center justify-center p-3 rounded-full bg-background shadow-xs">
              {latestAttempt.passed ? (
                <CheckCircle2 className="h-10 w-10 text-emerald-600" />
              ) : (
                <XCircle className="h-10 w-10 text-amber-600" />
              )}
            </div>

            <div>
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider mb-1 ${
                  latestAttempt.passed
                    ? "bg-emerald-600 text-white"
                    : "bg-amber-600 text-white"
                }`}
              >
                {latestAttempt.passed ? "Result: PASSED" : "Result: NOT PASSED"}
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                {latestAttempt.score} / {latestAttempt.max_score} pts ({latestAttempt.percentage}%)
              </h2>
            </div>

            <p className="text-xs sm:text-sm max-w-lg mx-auto text-muted-foreground">
              {latestAttempt.passed
                ? "🎉 Congratulations! You passed the quiz. The system recorded your completion on your syllabus."
                : `Required passing score is ${quiz.passing_score_percentage}%. Please review explanations below and try again.`}
            </p>

            <div className="flex items-center justify-center gap-3 pt-2">
              {isStillGrading && (
                <Button
                  variant="default"
                  size="sm"
                  onClick={handleRefreshResult}
                  disabled={isRefreshingResult}
                  className="gap-1.5 text-xs"
                >
                  <RotateCcw className={`h-3.5 w-3.5 ${isRefreshingResult ? "animate-spin" : ""}`} />
                  <span>{isRefreshingResult ? "Refreshing..." : "Refresh Result"}</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={handleStartQuiz}
                disabled={isSubmitting || attemptLimitReached}
                className="gap-1.5 text-xs bg-background hover:bg-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{attemptLimitReached ? "No Attempts Remaining" : "Retake Quiz"}</span>
              </Button>
            </div>
          </div>

          {/* Detailed Question-by-Question Breakdown */}
          <div className="space-y-4">
            <h3 className="text-base font-bold text-foreground flex items-center gap-2">
              <span>Detailed Automated Feedback</span>
              <span className="text-xs font-normal text-muted-foreground">
                ({latestAttempt.feedback.filter((f) => f.is_correct).length} / {quiz.questions.length} correct)
              </span>
            </h3>

            <div className="space-y-4">
              {quiz.questions.map((q, idx) => {
                const feedback = latestAttempt.feedback.find((f) => f.question_id === q.id);
                const pointsEarned = feedback?.points_earned ?? 0;
                const maxPoints = feedback?.max_points ?? q.points;
                const isCorrect = feedback?.is_correct ?? false;
                const isPartiallyCorrect = !isCorrect && pointsEarned > 0 && pointsEarned < maxPoints;
                const userAnswers = feedback?.user_answers ?? [];

                return (
                  <div
                    key={q.id}
                    className={`rounded-lg border p-4 space-y-3 text-xs sm:text-sm ${
                      isCorrect
                        ? "border-emerald-200 bg-emerald-50/20 dark:border-emerald-900/40 dark:bg-emerald-950/10"
                        : isPartiallyCorrect
                        ? "border-amber-300 bg-amber-50/35 dark:border-amber-800/60 dark:bg-amber-950/20"
                        : "border-rose-200 bg-rose-50/20 dark:border-rose-900/40 dark:bg-rose-950/10"
                    }`}
                  >
                    {/* Question Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {isCorrect ? (
                          <div className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" />
                            <span>Question {idx + 1}: Correct</span>
                          </div>
                        ) : isPartiallyCorrect ? (
                          <div className="flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                            <AlertCircle className="h-4 w-4" />
                            <span>Question {idx + 1}: Partially Correct</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                            <XCircle className="h-4 w-4" />
                            <span>Question {idx + 1}: Incorrect</span>
                          </div>
                        )}
                      </div>
                      <span className="font-mono text-xs font-semibold text-foreground">
                        {pointsEarned} / {q.points} pts
                      </span>
                    </div>

                    {/* Prompt */}
                    <p className="font-medium text-foreground whitespace-pre-line pl-6">
                      {q.prompt}
                    </p>

                    {/* Review Content: Code submission vs MCQ options */}
                    {q.type === "programming" ? (
                      (() => {
                        const isPendingJudge =
                          !isCorrect &&
                          Boolean(feedback?.explanation?.startsWith("Still grading..."));
                        const testResults = feedback?.test_results ?? [];
                        const passedTests = testResults.filter((t) => t.status === "AC").length;
                        const compileMessage = feedback?.compile_message;
                        return (
                          <div className="pl-6 space-y-3">
                            <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-emerald-400">
                              <div className="text-[11px] text-zinc-500 mb-1 border-b border-zinc-800 pb-1 flex items-center justify-between gap-2">
                                <span>Learner Code Submission</span>
                                <span
                                  className={`font-bold ${
                                    isCorrect
                                      ? "text-emerald-400"
                                      : isPendingJudge
                                      ? "text-amber-400"
                                      : "text-rose-400"
                                  }`}
                                >
                                  {feedback?.explanation || (isCorrect ? "Verdict: AC" : "Pending / Failed")}
                                </span>
                              </div>
                              <pre className="overflow-x-auto whitespace-pre-wrap">{userAnswers[0] || codeAnswers[q.id] || "# No code recorded"}</pre>
                            </div>

                            {compileMessage && (
                              <div className="rounded-lg border border-rose-300 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-1">
                                <div className="text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
                                  Compiler Output (CE)
                                </div>
                                <pre className="font-mono text-[11px] text-rose-800 dark:text-rose-200 overflow-x-auto whitespace-pre-wrap">
                                  {compileMessage}
                                </pre>
                              </div>
                            )}

                            {testResults.length > 0 && (
                              <div className="rounded-lg border border-border bg-background overflow-hidden">
                                <div className="px-3 py-2 bg-muted/50 border-b border-border flex items-center justify-between text-[11px]">
                                  <span className="font-semibold text-foreground">
                                    Test Case Breakdown
                                  </span>
                                  <span className="font-mono font-semibold text-muted-foreground">
                                    {passedTests} / {testResults.length} passed
                                  </span>
                                </div>
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="border-b border-border bg-muted/20 text-muted-foreground">
                                        <th className="py-1.5 px-2.5 font-semibold">Test</th>
                                        <th className="py-1.5 px-2.5 font-semibold">Input</th>
                                        <th className="py-1.5 px-2.5 font-semibold">Expected</th>
                                        <th className="py-1.5 px-2.5 font-semibold">Result</th>
                                        <th className="py-1.5 px-2.5 font-semibold text-right">Verdict</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                      {testResults.map((tc, tcIdx) => {
                                        const isHidden = tc.visibility === "hidden";
                                        const passed = tc.status === "AC";
                                        return (
                                          <tr key={tc.testCaseId || tcIdx} className="align-top">
                                            <td className="py-2 px-2.5 whitespace-nowrap font-medium text-foreground">
                                              <div>{isHidden ? `Hidden #${tcIdx + 1}` : `Public #${tcIdx + 1}`}</div>
                                              <div className="text-[10px] text-muted-foreground font-mono">
                                                {tc.executionMs}ms
                                              </div>
                                            </td>
                                            {isHidden ? (
                                              <td
                                                colSpan={3}
                                                className="py-2 px-2.5 text-muted-foreground italic"
                                              >
                                                Hidden test case — input &amp; expected output are protected
                                              </td>
                                            ) : (
                                              <>
                                                <td className="py-2 px-2.5 font-mono max-w-[140px]">
                                                  <pre className="whitespace-pre-wrap break-all text-[11px] text-foreground">
                                                    {tc.input ? tc.input.trimEnd() : "(empty)"}
                                                  </pre>
                                                </td>
                                                <td className="py-2 px-2.5 font-mono max-w-[140px]">
                                                  <pre className="whitespace-pre-wrap break-all text-[11px] text-emerald-700 dark:text-emerald-300">
                                                    {tc.expectedOutput ? tc.expectedOutput.trimEnd() : "(empty)"}
                                                  </pre>
                                                </td>
                                                <td className="py-2 px-2.5 font-mono max-w-[140px]">
                                                  <pre
                                                    className={`whitespace-pre-wrap break-all text-[11px] ${
                                                      passed
                                                        ? "text-emerald-700 dark:text-emerald-300"
                                                        : "text-rose-700 dark:text-rose-300"
                                                    }`}
                                                  >
                                                    {tc.actualOutput !== null && tc.actualOutput !== undefined
                                                      ? tc.actualOutput.trimEnd() || "(empty)"
                                                      : "(no output)"}
                                                  </pre>
                                                </td>
                                              </>
                                            )}
                                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                              <span
                                                className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                                  passed
                                                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300"
                                                    : "bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300"
                                                }`}
                                              >
                                                {tc.status}
                                              </span>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <span
                                className={`font-semibold ${
                                  isCorrect
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : isPendingJudge || isPartiallyCorrect
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-rose-600 dark:text-rose-400"
                                }`}
                              >
                                {isCorrect
                                  ? "✓ Automated Code Evaluation Passed"
                                  : isPendingJudge
                                  ? "⏳ Still grading — click Refresh Result above"
                                  : isPartiallyCorrect && testResults.length > 0
                                  ? `⚠ Automated Code Evaluation Partially Passed (${passedTests}/${testResults.length} test cases passed)`
                                  : testResults.length > 0
                                  ? `✗ Automated Code Evaluation Failed (${passedTests}/${testResults.length} test cases passed)`
                                  : "✗ Automated Code Evaluation Failed"}
                              </span>
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                    <div className="space-y-2 pl-6 pt-1">
                      {q.options.map((opt, optIdx) => {
                        const isChosen = userAnswers.includes(opt.id);
                        const isRightAnswer =
                          opt.is_correct ||
                          (feedback?.correct_answers?.includes(opt.id) ?? false) ||
                          (isCorrect && isChosen);
                        const letter = String.fromCharCode(65 + optIdx);

                        let optStyle = "border-border bg-background text-foreground";
                        if (isRightAnswer) {
                          optStyle =
                            "border-emerald-500 bg-emerald-100/60 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-200 font-medium";
                        } else if (isChosen && isPartiallyCorrect) {
                          optStyle =
                            "border-amber-500 bg-amber-100/60 text-amber-900 dark:bg-amber-950/70 dark:text-amber-200 font-medium";
                        } else if (isChosen && !isRightAnswer) {
                          optStyle =
                            "border-rose-500 bg-rose-100/60 text-rose-900 dark:bg-rose-950/70 dark:text-rose-200 line-through";
                        }

                        return (
                          <div
                            key={opt.id}
                            className={`flex items-center justify-between rounded-md border p-2.5 text-xs ${optStyle}`}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-bold">{letter}.</span>
                              <span>{opt.text}</span>
                            </div>

                            <div className="shrink-0 flex items-center gap-1 font-semibold text-[11px]">
                              {isRightAnswer && (
                                <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5">
                                  <Check className="h-3.5 w-3.5" /> Correct answer
                                </span>
                              )}
                              {isChosen && (
                                <span className="text-muted-foreground ml-2 text-[10px] font-normal italic">
                                  (Selected)
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    )}

                    {/* Explanation Box */}
                    {q.explanation && (
                      <div className="ml-6 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs space-y-1">
                        <div className="font-semibold text-primary flex items-center gap-1.5">
                          <Lightbulb className="h-3.5 w-3.5" />
                          <span>Instructor Explanation:</span>
                        </div>
                        <p className="text-muted-foreground pl-5 leading-relaxed">
                          {q.explanation}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Previous Attempts History */}
          {allAttempts.length > 1 && (
            <div className="border-t pt-4 space-y-2">
              <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                Attempt History ({allAttempts.length})
              </h4>
              <div className="space-y-1.5">
                {allAttempts.map((att, i) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between rounded-md border bg-muted/20 p-2 text-xs"
                  >
                    <span className="font-medium text-foreground">
                      Attempt {allAttempts.length - i}:{" "}
                      <span
                        className={
                          att.passed
                            ? "text-emerald-600 font-bold"
                            : "text-amber-600 font-bold"
                        }
                      >
                        {att.score}/{att.max_score} pts ({att.percentage}%) -{" "}
                        {att.passed ? "Passed" : "Failed"}
                      </span>
                    </span>
                    <span className="text-muted-foreground text-[11px]">
                      {new Date(att.submitted_at).toLocaleDateString("en-US", {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: "2-digit",
                        month: "2-digit",
                      })}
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


"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  Play,
  Send,
  RotateCcw,
  Clock,
  Cpu,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Terminal,
  Loader2,
  RefreshCw,
  Code2,
  Lock,
  EyeOff,
  History,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  assessmentsApi,
  adaptBackendCodingAssignment,
  adaptBackendCodeSubmission,
  adaptBackendJudgeJob,
} from "@/lib/api";
import {
  CodeSubmission,
  CodingAssignment,
  CodingLanguage,
  JudgeJobResult,
  JudgeVerdict,
} from "@/types/assessment";

interface LessonSubmissionCardProps {
  lessonId: string;
  lessonTitle: string;
  onAssignmentPassed?: (passed: boolean) => void;
  onSequentialBlocked?: (message: string) => void;
}

const LANGUAGE_LABELS: Record<string, string> = {
  python: "Python 3",
  cpp: "C++ (GCC)",
  javascript: "JavaScript (Node)",
  typescript: "TypeScript",
  java: "Java",
  go: "Go",
};

const VERDICT_META: Record<
  JudgeVerdict,
  { code: string; label: string; badgeClass: string }
> = {
  accepted: {
    code: "AC",
    label: "Accepted",
    badgeClass:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  wrong_answer: {
    code: "WA",
    label: "Wrong Answer",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  time_limit_exceeded: {
    code: "TLE",
    label: "Time Limit Exceeded",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  memory_limit_exceeded: {
    code: "MLE",
    label: "Memory Limit Exceeded",
    badgeClass:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  },
  compile_error: {
    code: "CE",
    label: "Compile Error",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  runtime_error: {
    code: "RTE",
    label: "Runtime Error",
    badgeClass:
      "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
  },
  internal_error: {
    code: "IE",
    label: "Sandbox Error",
    badgeClass:
      "bg-destructive/15 text-destructive border-destructive/30",
  },
};

export function LessonSubmissionCard(props: LessonSubmissionCardProps) {
  return (
    <LessonSubmissionCardContent key={props.lessonId} {...props} />
  );
}

function LessonSubmissionCardContent({
  lessonId,
  lessonTitle,
  onAssignmentPassed,
  onSequentialBlocked,
}: LessonSubmissionCardProps) {
  const [assignment, setAssignment] = useState<CodingAssignment | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSequentialLocked, setIsSequentialLocked] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [language, setLanguage] = useState<CodingLanguage>("python");
  const [sourceCode, setSourceCode] = useState("");
  const [attempts, setAttempts] = useState<CodeSubmission[]>([]);
  const [activeResult, setActiveResult] = useState<JudgeJobResult | null>(null);
  const [isRunningSample, setIsRunningSample] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPollTimer = useCallback(() => {
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const pollJobUntilDone = useCallback(
    (jobId: string, assignmentId: string, isSubmission: boolean) => {
      clearPollTimer();

      const poll = async (attemptCount: number) => {
        if (!isMountedRef.current) return;

        try {
          const jobDto = await assessmentsApi.getJudgeJobStatus(jobId);
          if (!isMountedRef.current) return;

          const adapted = adaptBackendJudgeJob(jobDto);
          setActiveResult(adapted);

          if (adapted.status === "queued" || adapted.status === "running") {
            if (attemptCount >= 60) {
              setActionError(
                "Code execution timed out while waiting for the sandbox worker. Please check submission history."
              );
              setIsRunningSample(false);
              setIsSubmitting(false);
              return;
            }
            pollTimeoutRef.current = setTimeout(() => {
              void poll(attemptCount + 1);
            }, 1500);
            return;
          }

          setIsRunningSample(false);
          setIsSubmitting(false);

          if (isSubmission) {
            const subsDto = await assessmentsApi
              .listMyCodeSubmissions(assignmentId)
              .catch(() => []);
            if (!isMountedRef.current) return;
            setAttempts(
              (subsDto ?? [])
                .map(adaptBackendCodeSubmission)
                .sort(
                  (a, b) =>
                    new Date(b.submittedAt).getTime() -
                    new Date(a.submittedAt).getTime()
                )
            );

            if (adapted.passed) {
              onAssignmentPassed?.(true);
            }
          }
        } catch (err) {
          if (!isMountedRef.current) return;
          setIsRunningSample(false);
          setIsSubmitting(false);
          if (err instanceof ApiClientError) {
            setActionError(err.message || "Failed to poll judge job status.");
          } else {
            setActionError("Lost connection to judge worker while polling.");
          }
        }
      };

      void poll(0);
    },
    [clearPollTimer, onAssignmentPassed]
  );

  useEffect(() => {
    let isMounted = true;

    async function loadAssignment() {
      setIsLoading(true);
      setLoadError(null);
      setIsSequentialLocked(false);

      try {
        const dto = await assessmentsApi.getLessonCodingAssignment(lessonId);
        if (!isMounted) return;

        if (!dto) {
          setAssignment(null);
          return;
        }

        const adapted = adaptBackendCodingAssignment(dto);
        const defaultLang = adapted.supportedLanguages[0] ?? "python";

        setAssignment(adapted);
        setLanguage(defaultLang);
        setSourceCode(adapted.starterCodeByLanguage[defaultLang] ?? "");

        const subsDto = await assessmentsApi
          .listMyCodeSubmissions(adapted.id)
          .catch(() => []);
        if (!isMounted) return;

        const adaptedSubs = (subsDto ?? [])
          .map(adaptBackendCodeSubmission)
          .sort(
            (a, b) =>
              new Date(b.submittedAt).getTime() -
              new Date(a.submittedAt).getTime()
          );
        setAttempts(adaptedSubs);

        const latest = adaptedSubs[0];
        if (latest) {
          setActiveResult({
            jobId: latest.jobId,
            submissionId: latest.id,
            assignmentId: latest.assignmentId,
            status: latest.status,
            verdict: latest.verdict,
            score: latest.score,
            maxScore: latest.maxScore,
            passedCount: latest.passedCount,
            totalCount: latest.totalCount,
            passed: latest.passed,
            compileError: latest.compileError,
            stdout: latest.stdout,
            stderr: latest.stderr,
            executionTimeMs: latest.executionTimeMs,
            memoryUsedKb: latest.memoryUsedKb,
            testCaseResults: latest.testCaseResults,
          });

          if (latest.status === "queued" || latest.status === "running") {
            setIsSubmitting(true);
            pollJobUntilDone(latest.jobId, adapted.id, true);
          }
        }
      } catch (err) {
        if (!isMounted) return;
        if (err instanceof ApiClientError) {
          if (err.statusCode === 404) {
            setAssignment(null);
            setLoadError(null);
          } else if (err.code === "SEQUENTIAL_PREREQUISITE_FAILED") {
            setIsSequentialLocked(true);
            setLoadError(
              err.message ||
                "You must complete the previous lesson before accessing this coding assignment."
            );
            onSequentialBlocked?.(err.message);
          } else {
            setLoadError(err.message || "Failed to load coding assignment.");
          }
        } else {
          setLoadError("Unable to connect to code judge service. Please retry.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadAssignment();

    return () => {
      isMounted = false;
    };
  }, [lessonId, reloadKey, onSequentialBlocked, pollJobUntilDone]);

  const handleLanguageChange = (nextLang: CodingLanguage) => {
    setLanguage(nextLang);
    if (!assignment) return;
    const prevStarter = assignment.starterCodeByLanguage[language] ?? "";
    if (!sourceCode.trim() || sourceCode === prevStarter) {
      setSourceCode(assignment.starterCodeByLanguage[nextLang] ?? "");
    }
  };

  const handleResetStarterCode = () => {
    if (!assignment) return;
    setSourceCode(assignment.starterCodeByLanguage[language] ?? "");
  };

  const handleRunSample = async () => {
    if (!assignment || !sourceCode.trim()) return;
    setActionError(null);
    setIsRunningSample(true);

    try {
      const job = await assessmentsApi.runSampleCode(assignment.id, {
        language,
        sourceCode,
      });
      if (!isMountedRef.current) return;

      const adapted = adaptBackendJudgeJob(job);
      setActiveResult(adapted);

      if (adapted.status === "queued" || adapted.status === "running") {
        pollJobUntilDone(adapted.jobId, assignment.id, false);
      } else {
        setIsRunningSample(false);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setIsRunningSample(false);
      if (err instanceof ApiClientError) {
        setActionError(err.message || "Failed to run sample tests.");
      } else {
        setActionError("Network error while sending code to sandbox.");
      }
    }
  };

  const handleSubmitCode = async () => {
    if (!assignment || !sourceCode.trim()) return;
    setActionError(null);
    setIsSubmitting(true);

    try {
      const subDto = await assessmentsApi.submitCode(assignment.id, {
        language,
        sourceCode,
      });
      if (!isMountedRef.current) return;

      const adaptedSub = adaptBackendCodeSubmission(subDto);
      setAttempts((prev) => [adaptedSub, ...prev]);

      setActiveResult({
        jobId: adaptedSub.jobId,
        submissionId: adaptedSub.id,
        assignmentId: adaptedSub.assignmentId,
        status: adaptedSub.status,
        verdict: adaptedSub.verdict,
        score: adaptedSub.score,
        maxScore: adaptedSub.maxScore,
        passedCount: adaptedSub.passedCount,
        totalCount: adaptedSub.totalCount,
        passed: adaptedSub.passed,
        compileError: adaptedSub.compileError,
        stdout: adaptedSub.stdout,
        stderr: adaptedSub.stderr,
        executionTimeMs: adaptedSub.executionTimeMs,
        memoryUsedKb: adaptedSub.memoryUsedKb,
        testCaseResults: adaptedSub.testCaseResults,
      });

      if (adaptedSub.status === "queued" || adaptedSub.status === "running") {
        pollJobUntilDone(adaptedSub.jobId, assignment.id, true);
      } else {
        setIsSubmitting(false);
        if (adaptedSub.passed) {
          onAssignmentPassed?.(true);
        }
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setIsSubmitting(false);
      if (err instanceof ApiClientError) {
        if (err.code === "SEQUENTIAL_PREREQUISITE_FAILED") {
          setIsSequentialLocked(true);
          onSequentialBlocked?.(err.message);
        }
        setActionError(err.message || "Failed to submit code.");
      } else {
        setActionError("Network error while submitting code.");
      }
    }
  };

  if (isLoading) {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
        <Loader2 className="size-7 animate-spin text-primary mx-auto" />
        <p className="text-xs text-muted-foreground">
          Loading coding assignment for &quot;{lessonTitle}&quot;...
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
          {isSequentialLocked
            ? "Assignment Locked (Sequential Learning)"
            : "Unable to Load Coding Assignment"}
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          {loadError}
        </p>
        {!isSequentialLocked && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadKey((k) => k + 1)}
            className="gap-1.5"
          >
            <RefreshCw className="size-3.5" />
            <span>Retry</span>
          </Button>
        )}
      </div>
    );
  }

  if (!assignment) {
    return (
      <div className="rounded-xl border border-border bg-card p-6 text-center space-y-3">
        <Code2 className="size-9 text-muted-foreground mx-auto" />
        <h3 className="text-base font-semibold text-foreground">
          No coding assignment for this lesson
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          This lesson does not have a Docker Sandbox coding challenge yet.
        </p>
      </div>
    );
  }

  const publicTestCases = assignment.testCases.filter((tc) => !tc.isHidden);
  const isBusy = isRunningSample || isSubmitting;

  return (
    <div className="space-y-4">
      {/* Problem Statement & Resource Limits */}
      <div className="bg-card text-card-foreground rounded-xl border border-border p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary mb-1.5">
              <Terminal className="size-3" />
              Docker Sandbox Judge
            </div>
            <h2 className="text-lg font-bold text-foreground">
              {assignment.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-muted-foreground">
              <Clock className="size-3 text-primary" />
              {assignment.timeLimitMs} ms
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-2 py-1 text-muted-foreground">
              <Cpu className="size-3 text-primary" />
              {assignment.memoryLimitMb} MB
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300 font-semibold">
              Pass: {assignment.passingScore}/{assignment.maxScore} pts
            </span>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-foreground/90 whitespace-pre-line leading-relaxed">
          {assignment.description}
        </p>

        {publicTestCases.length > 0 && (
          <div className="space-y-2 pt-1">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Sample Test Cases ({publicTestCases.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {publicTestCases.slice(0, 4).map((tc, idx) => (
                <div
                  key={tc.id}
                  className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs space-y-1.5 font-mono"
                >
                  <div className="text-[11px] font-sans font-semibold text-muted-foreground">
                    Sample #{idx + 1} ({tc.points} pts)
                  </div>
                  <div>
                    <span className="text-muted-foreground">Input: </span>
                    <span className="text-foreground break-all">
                      {tc.input || "(empty)"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Expected: </span>
                    <span className="text-emerald-700 dark:text-emerald-300 break-all">
                      {tc.expectedOutput}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Code Editor */}
      <div className="bg-card text-card-foreground rounded-xl border border-border p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="coding-lang-select"
              className="text-xs font-semibold text-foreground"
            >
              Language:
            </label>
            <select
              id="coding-lang-select"
              value={language}
              onChange={(e) =>
                handleLanguageChange(e.target.value as CodingLanguage)
              }
              disabled={isBusy}
              className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {(assignment.supportedLanguages.length > 0
                ? assignment.supportedLanguages
                : (["python", "cpp"] as CodingLanguage[])
              ).map((lang) => (
                <option key={lang} value={lang}>
                  {LANGUAGE_LABELS[lang] ?? lang}
                </option>
              ))}
            </select>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleResetStarterCode}
            disabled={isBusy}
            className="gap-1 text-xs text-muted-foreground"
          >
            <RotateCcw className="size-3" />
            <span>Reset Starter Code</span>
          </Button>
        </div>

        <textarea
          value={sourceCode}
          onChange={(e) => setSourceCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Tab") {
              e.preventDefault();
              const target = e.currentTarget;
              const start = target.selectionStart;
              const end = target.selectionEnd;
              const nextValue =
                sourceCode.substring(0, start) +
                "  " +
                sourceCode.substring(end);
              setSourceCode(nextValue);
              requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
              });
            }
          }}
          rows={12}
          spellCheck={false}
          placeholder="Write your solution here..."
          className="w-full rounded-lg border border-border bg-zinc-950 text-zinc-100 p-3 font-mono text-xs leading-relaxed focus:outline-none focus:ring-1 focus:ring-primary resize-y"
        />

        {actionError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2"
          >
            <AlertCircle className="size-4 shrink-0" />
            <span>{actionError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRunSample}
            disabled={isBusy || !sourceCode.trim()}
            className="gap-1.5"
          >
            {isRunningSample ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Play className="size-3.5" />
            )}
            <span>{isRunningSample ? "Running..." : "Run Sample"}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleSubmitCode}
            disabled={isBusy || !sourceCode.trim()}
            className="gap-1.5"
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
            <span>{isSubmitting ? "Judging..." : "Submit Code"}</span>
          </Button>
        </div>
      </div>

      {/* Live Judge Result / Sandbox Output */}
      {activeResult && (
        <div className="bg-card text-card-foreground rounded-xl border border-border p-4 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                Sandbox Result
              </h3>
              {(activeResult.status === "queued" ||
                activeResult.status === "running") && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                  <Loader2 className="size-3 animate-spin" />
                  {activeResult.status === "queued"
                    ? "Queued in Redis..."
                    : "Running in Docker Sandbox..."}
                </span>
              )}
              {activeResult.verdict && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    VERDICT_META[activeResult.verdict].badgeClass
                  }`}
                >
                  {VERDICT_META[activeResult.verdict].code} &bull;{" "}
                  {VERDICT_META[activeResult.verdict].label}
                </span>
              )}
            </div>

            {activeResult.status === "completed" && (
              <div className="flex items-center gap-3 text-xs font-mono text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {activeResult.score}/{activeResult.maxScore} pts (
                  {activeResult.passedCount}/{activeResult.totalCount} passed)
                </span>
                {activeResult.executionTimeMs !== undefined && (
                  <span>{activeResult.executionTimeMs} ms</span>
                )}
                {activeResult.memoryUsedKb !== undefined && (
                  <span>{Math.round(activeResult.memoryUsedKb / 1024)} MB</span>
                )}
              </div>
            )}
          </div>

          {activeResult.compileError && (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                Compile Error
              </span>
              <pre className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-[11px] font-mono text-rose-700 dark:text-rose-300 overflow-x-auto whitespace-pre-wrap">
                {activeResult.compileError}
              </pre>
            </div>
          )}

          {activeResult.stderr && (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                Standard Error (stderr)
              </span>
              <pre className="rounded-lg border border-border bg-muted/40 p-3 text-[11px] font-mono text-foreground overflow-x-auto whitespace-pre-wrap">
                {activeResult.stderr}
              </pre>
            </div>
          )}

          {activeResult.stdout && (
            <div className="space-y-1">
              <span className="text-xs font-semibold text-muted-foreground">
                Standard Output (stdout)
              </span>
              <pre className="rounded-lg border border-border bg-muted/40 p-3 text-[11px] font-mono text-foreground overflow-x-auto whitespace-pre-wrap">
                {activeResult.stdout}
              </pre>
            </div>
          )}

          {activeResult.testCaseResults.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Test Cases
              </h4>
              <div className="space-y-2">
                {activeResult.testCaseResults.map((tc, idx) => (
                  <div
                    key={tc.testCaseId || idx}
                    className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                      tc.passed
                        ? "border-emerald-500/30 bg-emerald-500/5"
                        : "border-rose-500/30 bg-rose-500/5"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold flex items-center gap-1.5 text-foreground">
                        {tc.passed ? (
                          <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="size-3.5 text-rose-600 dark:text-rose-400" />
                        )}
                        {tc.isHidden ? (
                          <span className="inline-flex items-center gap-1">
                            <EyeOff className="size-3 text-muted-foreground" />
                            Hidden Test Case #{idx + 1}
                          </span>
                        ) : (
                          `Test Case #${idx + 1}`
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {VERDICT_META[tc.status]?.code ?? tc.status}
                        {tc.executionTimeMs !== undefined
                          ? ` • ${tc.executionTimeMs} ms`
                          : ""}
                      </span>
                    </div>

                    {!tc.isHidden && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
                        <div className="rounded bg-background/70 p-2 border border-border/60">
                          <div className="text-muted-foreground font-sans text-[10px]">
                            Input
                          </div>
                          <div className="break-all text-foreground">
                            {tc.input ?? "(empty)"}
                          </div>
                        </div>
                        <div className="rounded bg-background/70 p-2 border border-border/60">
                          <div className="text-muted-foreground font-sans text-[10px]">
                            Expected
                          </div>
                          <div className="break-all text-emerald-700 dark:text-emerald-300">
                            {tc.expectedOutput ?? ""}
                          </div>
                        </div>
                        <div className="rounded bg-background/70 p-2 border border-border/60">
                          <div className="text-muted-foreground font-sans text-[10px]">
                            Actual
                          </div>
                          <div className="break-all text-foreground">
                            {tc.actualOutput ?? tc.stdout ?? "(none)"}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Submission Attempts History */}
      {attempts.length > 0 && (
        <div className="bg-card text-card-foreground rounded-xl border border-border p-4 shadow-xs space-y-3">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <History className="size-4 text-primary" />
            <span>Submission History ({attempts.length})</span>
          </h3>
          <div className="space-y-2">
            {attempts.map((att, idx) => {
              const verdictMeta = att.verdict
                ? VERDICT_META[att.verdict]
                : undefined;
              return (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-foreground">
                      #{attempts.length - idx}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {LANGUAGE_LABELS[att.language] ?? att.language}
                    </span>
                    {verdictMeta ? (
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${verdictMeta.badgeClass}`}
                      >
                        {verdictMeta.code}
                      </span>
                    ) : (
                      <span className="text-[11px] text-primary font-medium">
                        {att.status}
                      </span>
                    )}
                    <span className="font-mono text-foreground font-semibold">
                      {att.score}/{att.maxScore} pts
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(att.submittedAt).toLocaleString()}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setLanguage(att.language);
                        setSourceCode(att.sourceCode);
                        setActiveResult({
                          jobId: att.jobId,
                          submissionId: att.id,
                          assignmentId: att.assignmentId,
                          status: att.status,
                          verdict: att.verdict,
                          score: att.score,
                          maxScore: att.maxScore,
                          passedCount: att.passedCount,
                          totalCount: att.totalCount,
                          passed: att.passed,
                          compileError: att.compileError,
                          stdout: att.stdout,
                          stderr: att.stderr,
                          executionTimeMs: att.executionTimeMs,
                          memoryUsedKb: att.memoryUsedKb,
                          testCaseResults: att.testCaseResults,
                        });
                      }}
                    >
                      Inspect
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

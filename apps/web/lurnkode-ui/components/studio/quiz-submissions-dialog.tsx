"use client";

import { useState, useEffect, useCallback } from "react";
import {
  X,
  CheckCircle2,
  XCircle,
  Award,
  Users,
  Search,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  Save,
  Code2,
  FileQuestion,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  assessmentsApi,
  adaptBackendAssessmentSubmission,
} from "@/lib/api";
import { AssessmentSubmissionSummary } from "@/types/assessment";

interface QuizSubmissionsDialogProps {
  courseId: string;
  courseTitle: string;
  lessonId?: string;
  lessonTitle?: string;
  isOpen: boolean;
  onClose: () => void;
}

export function QuizSubmissionsDialog({
  courseId,
  courseTitle,
  lessonId,
  lessonTitle,
  isOpen,
  onClose,
}: QuizSubmissionsDialogProps) {
  const [submissions, setSubmissions] = useState<AssessmentSubmissionSummary[]>(
    []
  );
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [typeFilter, setTypeFilter] = useState<"all" | "mcq" | "code">("all");
  const [searchLearner, setSearchLearner] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedSubmission, setSelectedSubmission] =
    useState<AssessmentSubmissionSummary | null>(null);
  const [gradeScore, setGradeScore] = useState<number>(0);
  const [gradePassed, setGradePassed] = useState<boolean>(true);
  const [gradeFeedback, setGradeFeedback] = useState<string>("");
  const [isSavingGrade, setIsSavingGrade] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const limit = 10;

  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    async function loadSubmissions() {
      setIsLoading(true);
      setLoadError(null);

      try {
        const query = {
          page,
          limit,
          type: typeFilter === "all" ? undefined : typeFilter,
        };
        const res = lessonId
          ? await assessmentsApi.listLessonSubmissions(lessonId, query)
          : await assessmentsApi.listCourseSubmissions(courseId, query);

        if (!isMounted) return;

        const adapted = (res.data ?? []).map(adaptBackendAssessmentSubmission);
        setSubmissions(adapted);
        setTotalItems(res.meta?.totalItems ?? adapted.length);
        setTotalPages(Math.max(1, res.meta?.totalPages ?? 1));
      } catch (err) {
        if (!isMounted) return;
        setLoadError(
          err instanceof ApiClientError
            ? err.message
            : "Failed to load learner submissions."
        );
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadSubmissions();

    return () => {
      isMounted = false;
    };
  }, [isOpen, courseId, lessonId, page, typeFilter, reloadKey]);

  const handleSelectSubmission = useCallback(
    (sub: AssessmentSubmissionSummary | null) => {
      setSelectedSubmission(sub);
      setGradeError(null);
      if (sub) {
        setGradeScore(sub.score);
        setGradePassed(sub.passed);
        setGradeFeedback(sub.feedback ?? "");
      }
    },
    []
  );

  const handleSaveGrade = async () => {
    if (!selectedSubmission) return;
    setIsSavingGrade(true);
    setGradeError(null);

    try {
      const updatedDto = await assessmentsApi.gradeSubmission(
        selectedSubmission.id,
        {
          score: Number(gradeScore),
          passed: gradePassed,
          feedback: gradeFeedback.trim() || null,
        }
      );
      const updated = adaptBackendAssessmentSubmission(updatedDto);
      setSubmissions((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSelectedSubmission(updated);
    } catch (err) {
      setGradeError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to update submission grade."
      );
    } finally {
      setIsSavingGrade(false);
    }
  };

  if (!isOpen) return null;

  const filtered = submissions.filter(
    (sub) =>
      !searchLearner.trim() ||
      sub.learnerName.toLowerCase().includes(searchLearner.toLowerCase()) ||
      (sub.learnerEmail || "")
        .toLowerCase()
        .includes(searchLearner.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-5xl rounded-2xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Award className="size-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Student Submissions &amp; Grading
              </h2>
              <p className="text-xs text-muted-foreground truncate max-w-md">
                {lessonTitle
                  ? `Lesson: ${lessonTitle}`
                  : `Course: ${courseTitle}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="px-6 py-3 border-b border-border bg-background/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-1 min-w-[220px]">
            <div className="relative flex-1 max-w-xs">
              <Search className="absolute left-3 top-2.5 size-3.5 text-muted-foreground" />
              <input
                autoComplete="off"
                type="text"
                placeholder="Filter by learner name or email..."
                value={searchLearner}
                onChange={(e) => setSearchLearner(e.target.value)}
                className="w-full rounded-lg border border-border bg-background pl-9 pr-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
              {(["all", "mcq", "code"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTypeFilter(t);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium capitalize transition-colors ${
                    typeFilter === t
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <span className="text-xs text-muted-foreground">
            Total <strong className="text-foreground">{totalItems}</strong>{" "}
            submissions
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="size-6 animate-spin text-primary mx-auto" />
              <p className="text-xs text-muted-foreground">
                Loading submissions...
              </p>
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 p-6 text-center space-y-3"
            >
              <AlertCircle className="size-7 text-destructive mx-auto" />
              <p className="text-xs text-destructive">{loadError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReloadKey((k) => k + 1)}
                className="gap-1.5"
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-muted-foreground space-y-2">
              <Users className="size-8 mx-auto text-muted-foreground/60" />
              <p>No submissions found matching the current filters.</p>
            </div>
          ) : (
            <div className="rounded-xl border border-border overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[10px] font-semibold">
                  <tr>
                    <th className="px-4 py-3">Learner</th>
                    <th className="px-4 py-3">Type / Lesson</th>
                    <th className="px-4 py-3">Submitted</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((sub) => {
                    const isExpanded = selectedSubmission?.id === sub.id;
                    return (
                      <tr
                        key={sub.id}
                        className="hover:bg-muted/20 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-foreground">
                            {sub.learnerName}
                          </div>
                          {sub.learnerEmail && (
                            <div className="text-[11px] text-muted-foreground font-mono">
                              {sub.learnerEmail}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-medium text-foreground">
                            {sub.type === "code" ? (
                              <Code2 className="size-3.5 text-primary shrink-0" />
                            ) : (
                              <FileQuestion className="size-3.5 text-primary shrink-0" />
                            )}
                            <span className="uppercase text-[10px] font-bold">
                              {sub.type}
                            </span>
                            {sub.language && (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                ({sub.language})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground truncate max-w-[180px]">
                            {sub.lessonTitle}
                          </div>
                        </td>

                        <td className="px-4 py-3 text-muted-foreground">
                          {new Date(sub.submittedAt).toLocaleString()}
                        </td>

                        <td className="px-4 py-3 font-mono font-bold text-foreground">
                          {sub.score} / {sub.maxScore}
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              sub.passed
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                            }`}
                          >
                            {sub.passed ? (
                              <>
                                <CheckCircle2 className="size-3" /> Passed
                              </>
                            ) : (
                              <>
                                <XCircle className="size-3" /> Failed
                              </>
                            )}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              handleSelectSubmission(isExpanded ? null : sub)
                            }
                            className="gap-1 text-xs"
                          >
                            <span>{isExpanded ? "Close" : "Inspect"}</span>
                            {isExpanded ? (
                              <ChevronUp className="size-3" />
                            ) : (
                              <ChevronDown className="size-3" />
                            )}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Selected Submission Detail & Manual Grading */}
          {selectedSubmission && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-primary/20 pb-3">
                <h4 className="text-sm font-bold text-foreground">
                  Submission Details —{" "}
                  <span className="text-primary">
                    {selectedSubmission.learnerName}
                  </span>
                </h4>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => handleSelectSubmission(null)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>

              {selectedSubmission.type === "code" && (
                <div className="space-y-3">
                  {selectedSubmission.sourceCode && (
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-foreground">
                        Submitted Source Code ({selectedSubmission.language})
                      </span>
                      <pre className="rounded-lg border border-border bg-zinc-950 text-zinc-100 p-3 text-[11px] font-mono overflow-x-auto max-h-60">
                        {selectedSubmission.sourceCode}
                      </pre>
                    </div>
                  )}

                  {selectedSubmission.testCaseResults.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-foreground">
                        Sandbox Test Case Results
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {selectedSubmission.testCaseResults.map((tc, idx) => (
                          <div
                            key={tc.testCaseId || idx}
                            className={`rounded-md border p-2 text-[11px] flex items-center justify-between ${
                              tc.passed
                                ? "border-emerald-500/30 bg-emerald-500/10"
                                : "border-rose-500/30 bg-rose-500/10"
                            }`}
                          >
                            <span className="font-medium text-foreground">
                              Test #{idx + 1} {tc.isHidden ? "(Hidden)" : ""}
                            </span>
                            <span className="font-mono text-muted-foreground">
                              {tc.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {selectedSubmission.type === "mcq" &&
                selectedSubmission.quizAnswers.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-foreground">
                      MCQ Answers Breakdown
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedSubmission.quizAnswers.map((ans, idx) => (
                        <div
                          key={ans.questionId || idx}
                          className={`rounded-md border p-2.5 text-xs flex items-center justify-between ${
                            ans.isCorrect
                              ? "border-emerald-500/30 bg-emerald-500/10"
                              : "border-rose-500/30 bg-rose-500/10"
                          }`}
                        >
                          <span className="font-medium text-foreground">
                            Question #{idx + 1}: Option{" "}
                            {String.fromCharCode(65 + ans.selectedOptionIndex)}
                          </span>
                          <span className="font-mono text-[11px]">
                            {ans.isCorrect ? "Correct" : "Incorrect"} (
                            {ans.pointsEarned} pts)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* Manual Grade / Feedback Form */}
              <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                <h5 className="text-xs font-bold text-foreground">
                  Instructor Grade &amp; Feedback
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Score (max {selectedSubmission.maxScore})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={selectedSubmission.maxScore}
                      value={gradeScore}
                      onChange={(e) => setGradeScore(Number(e.target.value))}
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Outcome
                    </label>
                    <select
                      value={gradePassed ? "passed" : "failed"}
                      onChange={(e) =>
                        setGradePassed(e.target.value === "passed")
                      }
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                    >
                      <option value="passed">Passed</option>
                      <option value="failed">Failed</option>
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[11px] font-semibold text-muted-foreground">
                      Feedback
                    </label>
                    <input
                      type="text"
                      value={gradeFeedback}
                      onChange={(e) => setGradeFeedback(e.target.value)}
                      placeholder="Optional feedback for learner..."
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                </div>

                {gradeError && (
                  <p className="text-xs text-destructive">{gradeError}</p>
                )}

                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="xs"
                    onClick={handleSaveGrade}
                    disabled={isSavingGrade}
                    className="gap-1.5"
                  >
                    {isSavingGrade ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Save className="size-3" />
                    )}
                    <span>Save Grade</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-6 py-3 bg-muted/20 text-xs">
            <span className="text-muted-foreground">
              Page <strong className="text-foreground">{page}</strong> of{" "}
              <strong className="text-foreground">{totalPages}</strong>
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-3.5" />
                <span>Prev</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <span>Next</span>
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

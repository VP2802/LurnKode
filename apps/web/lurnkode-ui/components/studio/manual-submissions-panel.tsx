"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardCheck, Clock, Download, Paperclip, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { assignmentsApi, type ManualSubmissionSummary } from "@/lib/api/assignments";

interface ManualSubmissionsPanelProps {
  courseId: string;
  lessonTitleById?: Record<string, string>;
}

export function ManualSubmissionsPanel({
  courseId,
  lessonTitleById = {},
}: ManualSubmissionsPanelProps) {
  const [submissions, setSubmissions] = useState<ManualSubmissionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gradingId, setGradingId] = useState<string | null>(null);
  const [draftScores, setDraftScores] = useState<Record<string, string>>({});
  const [draftMaxScores, setDraftMaxScores] = useState<Record<string, string>>({});
  const [draftFeedback, setDraftFeedback] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await assignmentsApi.listCourseSubmissions(courseId);
      setSubmissions(rows);
      const scores: Record<string, string> = {};
      const maxes: Record<string, string> = {};
      const fbs: Record<string, string> = {};
      for (const r of rows) {
        scores[r.id] = r.score !== null && r.score !== undefined ? String(r.score) : "";
        maxes[r.id] = String(r.maxScore ?? 100);
        fbs[r.id] = r.feedback ?? "";
      }
      setDraftScores(scores);
      setDraftMaxScores(maxes);
      setDraftFeedback(fbs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load manual assignment submissions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    assignmentsApi
      .listCourseSubmissions(courseId)
      .then((rows) => {
        if (!active) return;
        setError(null);
        setSubmissions(rows);
        const scores: Record<string, string> = {};
        const maxes: Record<string, string> = {};
        const fbs: Record<string, string> = {};
        for (const r of rows) {
          scores[r.id] = r.score !== null && r.score !== undefined ? String(r.score) : "";
          maxes[r.id] = String(r.maxScore ?? 100);
          fbs[r.id] = r.feedback ?? "";
        }
        setDraftScores(scores);
        setDraftMaxScores(maxes);
        setDraftFeedback(fbs);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load manual assignment submissions.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId]);

  const handleDownload = async (sub: ManualSubmissionSummary) => {
    try {
      const detail = await assignmentsApi.getSubmissionDetail(sub.id);
      if (!detail.fileContent) return;
      const a = document.createElement("a");
      a.href = detail.fileContent;
      a.download = detail.fileName || `submission-${sub.id.slice(0, 8)}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download file.");
    }
  };

  const handleGrade = async (sub: ManualSubmissionSummary) => {
    const score = Number(draftScores[sub.id]);
    const maxScore = Number(draftMaxScores[sub.id] || sub.maxScore || 100);
    if (!Number.isFinite(score) || score < 0 || score > maxScore) {
      setError(`Score must be a number between 0 and ${maxScore}.`);
      return;
    }
    setError(null);
    setGradingId(sub.id);
    try {
      const updated = await assignmentsApi.gradeSubmission(sub.id, {
        score,
        maxScore,
        feedback: draftFeedback[sub.id]?.trim() || null,
      });
      setSubmissions((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save grade.");
    } finally {
      setGradingId(null);
    }
  };

  return (
    <section className="space-y-4 pt-6 border-t border-border">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-primary" />
            <span>Manual Assignment Submissions</span>
            <span className="text-xs font-normal text-muted-foreground">
              ({submissions.length})
            </span>
          </h2>
          <p className="text-xs text-muted-foreground">
            Review learner file/text assignment attempts and publish manual scores &amp; feedback.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5 text-xs">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Refresh</span>
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-300 bg-rose-50/80 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border bg-card p-6 text-center text-xs text-muted-foreground">
          Loading manual assignment submissions...
        </div>
      ) : submissions.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-6 text-center text-xs text-muted-foreground">
          No learner manual assignment submissions for this course yet.
        </div>
      ) : (
        <div className="space-y-3">
          {submissions.map((sub) => {
            const isGraded = sub.status === "graded";
            const lessonLabel = lessonTitleById[sub.lessonId] || `Lesson ${sub.lessonId.slice(0, 8)}`;
            return (
              <div
                key={sub.id}
                className="rounded-xl border bg-card p-4 shadow-xs space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-foreground">{lessonLabel}</span>
                    <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                      Learner: {sub.learnerId.slice(0, 8)}
                    </span>
                    <span className="rounded bg-muted px-2 py-0.5 font-semibold text-foreground">
                      Attempt #{sub.attemptNumber}
                    </span>
                    {isGraded ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        <span>
                          Graded ({sub.score}/{sub.maxScore})
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-300">
                        <Clock className="h-3 w-3" />
                        <span>Pending Review</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {new Date(sub.submittedAt).toLocaleString("en-GB")}
                  </span>
                </div>

                {sub.textAnswer && (
                  <div className="rounded-md border bg-muted/30 p-2.5 text-foreground whitespace-pre-wrap">
                    {sub.textAnswer}
                  </div>
                )}

                {sub.fileName && (
                  <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <Paperclip className="h-3.5 w-3.5" />
                      <span className="font-mono text-foreground">{sub.fileName}</span>
                      {sub.fileSize ? (
                        <span>({(sub.fileSize / 1024).toFixed(1)} KB)</span>
                      ) : null}
                    </div>
                    {sub.hasFile && (
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => handleDownload(sub)}
                        className="gap-1 text-[11px]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download File</span>
                      </Button>
                    )}
                  </div>
                )}

                {/* Inline Grading Form */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1 border-t border-border/60 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Score</label>
                    <input
                      type="number"
                      min={0}
                      max={Number(draftMaxScores[sub.id] || 100)}
                      value={draftScores[sub.id] ?? ""}
                      onChange={(e) =>
                        setDraftScores((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      placeholder="0-100"
                      className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Max</label>
                    <input
                      type="number"
                      min={1}
                      value={draftMaxScores[sub.id] ?? "100"}
                      onChange={(e) =>
                        setDraftMaxScores((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-6 space-y-1">
                    <label className="text-[11px] font-semibold text-muted-foreground">Feedback</label>
                    <input
                      type="text"
                      value={draftFeedback[sub.id] ?? ""}
                      onChange={(e) =>
                        setDraftFeedback((prev) => ({ ...prev, [sub.id]: e.target.value }))
                      }
                      placeholder="Write constructive feedback for the learner..."
                      className="w-full rounded-md border bg-background px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleGrade(sub)}
                      disabled={gradingId === sub.id || !draftScores[sub.id]}
                      className="w-full text-xs"
                    >
                      {gradingId === sub.id ? "Saving..." : isGraded ? "Update Grade" : "Save Grade"}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

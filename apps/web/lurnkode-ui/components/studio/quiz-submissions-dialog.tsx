"use client";

import { useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Quiz } from "@/lib/db/schema";
import { mockDb } from "@/lib/db/mock-db";
import {
  assessmentsApi,
  type LiveAssessmentAttempt,
  type LiveAssessmentSummary,
} from "@/lib/api/assessments";

interface QuizSubmissionsDialogProps {
  quiz?: Quiz | null;
  liveAssessment?: LiveAssessmentSummary | null;
  isOpen: boolean;
  onClose: () => void;
}

interface UnifiedAttemptRow {
  id: string;
  learnerLabel: string;
  learnerSubLabel: string;
  status: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  submittedAt: string;
}

export function QuizSubmissionsDialog({
  quiz,
  liveAssessment,
  isOpen,
  onClose,
}: QuizSubmissionsDialogProps) {
  const [searchLearner, setSearchLearner] = useState("");
  const [liveAttempts, setLiveAttempts] = useState<LiveAssessmentAttempt[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const loadLive = async () => {
    if (!liveAssessment) return;
    setIsLoading(true);
    try {
      const rows = await assessmentsApi.listAssessmentAttempts(liveAssessment.id);
      setLiveAttempts(rows);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !liveAssessment) return;
    let active = true;
    assessmentsApi
      .listAssessmentAttempts(liveAssessment.id)
      .then((rows) => {
        if (active) setLiveAttempts(rows);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, liveAssessment]);

  if (!isOpen || (!quiz && !liveAssessment)) return null;

  const title = liveAssessment?.title ?? quiz?.title ?? "Assessment";

  const allRows: UnifiedAttemptRow[] = liveAssessment
    ? liveAttempts.map((att) => {
        const maxScore = att.maxScore || 1;
        const pct = Math.round((att.score / maxScore) * 100);
        return {
          id: att.id,
          learnerLabel: `Learner ${att.userId.slice(0, 8)}`,
          learnerSubLabel: att.userId,
          status: att.status,
          score: att.score,
          maxScore: att.maxScore,
          percentage: pct,
          passed: att.status === "completed" && pct >= 70,
          submittedAt: att.completedAt || att.submittedAt || att.startedAt,
        };
      })
    : quiz
    ? mockDb.getQuizStatistics(quiz.id).attempts.map((att) => ({
        id: att.id,
        learnerLabel: att.learner_name || `Learner ${att.learner_id.slice(0, 8)}`,
        learnerSubLabel: att.learner_email || att.learner_id,
        status: "completed",
        score: att.score,
        maxScore: att.max_score,
        percentage: att.percentage,
        passed: att.passed,
        submittedAt: att.submitted_at,
      }))
    : [];

  const filtered = allRows.filter(
    (att) =>
      !searchLearner.trim() ||
      att.learnerLabel.toLowerCase().includes(searchLearner.toLowerCase()) ||
      att.learnerSubLabel.toLowerCase().includes(searchLearner.toLowerCase()) ||
      att.status.toLowerCase().includes(searchLearner.toLowerCase()),
  );

  const totalSubmissions = allRows.length;
  const uniqueLearners = new Set(allRows.map((a) => a.learnerSubLabel)).size;
  const avgPercentage =
    totalSubmissions > 0
      ? Math.round(
          allRows.reduce((acc, a) => acc + a.percentage, 0) / totalSubmissions,
        )
      : 0;
  const passRate =
    totalSubmissions > 0
      ? Math.round(
          (allRows.filter((a) => a.passed).length / totalSubmissions) * 100,
        )
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl rounded-2xl border bg-card text-card-foreground shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Assessment Gradebook &amp; Attempt History
              </h2>
              <p className="text-xs text-muted-foreground truncate max-w-md">
                Assessment: <span className="font-semibold text-foreground">{title}</span>
                {liveAssessment && (
                  <span className="ml-2 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Live M3
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {liveAssessment && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={loadLive}
                disabled={isLoading}
                className="gap-1 text-xs"
              >
                <RefreshCw className={`h-3 w-3 ${isLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close gradebook dialog"
              className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-6 border-b bg-background text-xs">
          <div className="rounded-xl border bg-muted/20 p-3.5 space-y-1">
            <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <Users className="h-3.5 w-3.5" /> Total Attempts
            </span>
            <p className="text-xl font-extrabold text-foreground">
              {totalSubmissions}
            </p>
          </div>

          <div className="rounded-xl border bg-muted/20 p-3.5 space-y-1">
            <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <Users className="h-3.5 w-3.5" /> Unique Learners
            </span>
            <p className="text-xl font-extrabold text-foreground">
              {uniqueLearners}
            </p>
          </div>

          <div className="rounded-xl border bg-muted/20 p-3.5 space-y-1">
            <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <Award className="h-3.5 w-3.5" /> Average Score
            </span>
            <p className="text-xl font-extrabold text-foreground">
              {avgPercentage}%
            </p>
          </div>

          <div className="rounded-xl border bg-muted/20 p-3.5 space-y-1">
            <span className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Pass Rate
            </span>
            <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
              {passRate}%
            </p>
          </div>
        </div>

        {/* Filter & Table */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          <div className="relative max-w-sm">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchLearner}
              onChange={(e) => setSearchLearner(e.target.value)}
              placeholder="Filter by learner ID or status..."
              className="w-full rounded-lg border bg-background pl-9 pr-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          {isLoading ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              Loading live assessment attempts from M3...
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed py-10 text-center text-xs text-muted-foreground">
              No learner attempts recorded for this assessment yet.
            </div>
          ) : (
            <div className="rounded-xl border overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b bg-muted/40 text-muted-foreground">
                    <th className="py-2.5 px-3 font-semibold">Learner</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold">Score</th>
                    <th className="py-2.5 px-3 font-semibold">Outcome</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {filtered.map((att) => (
                    <tr key={att.id} className="hover:bg-muted/20">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-foreground">{att.learnerLabel}</div>
                        <div className="font-mono text-[10px] text-muted-foreground">{att.learnerSubLabel}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 rounded bg-muted px-2 py-0.5 font-mono text-[10px] uppercase text-foreground">
                          <Clock className="h-3 w-3 text-muted-foreground" />
                          {att.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-foreground">
                        {att.score} / {att.maxScore} pts ({att.percentage}%)
                      </td>
                      <td className="py-2.5 px-3">
                        {att.passed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                            <XCircle className="h-3 w-3" /> Not Passed
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[11px] text-muted-foreground whitespace-nowrap">
                        {new Date(att.submittedAt).toLocaleString("en-GB")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t px-6 py-3 bg-muted/20">
          <Button variant="outline" size="sm" onClick={onClose} className="text-xs">
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}

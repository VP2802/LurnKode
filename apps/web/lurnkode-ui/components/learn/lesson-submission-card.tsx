"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileCode,
  Paperclip,
  UploadCloud,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { assignmentsApi, type ManualSubmissionSummary } from "@/lib/api/assignments";

const MAX_FILE_BYTES = 1024 * 1024; // 1 MB

interface LocalAttempt {
  id: string;
  attemptNumber: number;
  submittedAt: string;
  status: "pending" | "graded";
  fileName?: string | null;
  fileSize?: number | null;
  hasFile?: boolean;
  textAnswer?: string | null;
  score?: number | null;
  maxScore?: number;
  feedback?: string | null;
}

interface LessonSubmissionCardProps {
  courseId?: string;
  lessonId?: string;
  lessonTitle: string;
  dueDate?: string;
}

function formatSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatTimestamp(isoOrStr: string): string {
  const date = new Date(isoOrStr);
  if (Number.isNaN(date.getTime())) return isoOrStr;
  return date.toLocaleString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}

function mapSummary(s: ManualSubmissionSummary): LocalAttempt {
  return {
    id: s.id,
    attemptNumber: s.attemptNumber,
    submittedAt: s.submittedAt,
    status: s.status,
    fileName: s.fileName,
    fileSize: s.fileSize,
    hasFile: s.hasFile,
    textAnswer: s.textAnswer,
    score: s.score,
    maxScore: s.maxScore,
    feedback: s.feedback,
  };
}

export function LessonSubmissionCard({
  courseId,
  lessonId,
  lessonTitle,
  dueDate = "23:59, 05/10/2026",
}: LessonSubmissionCardProps) {
  const isLive = Boolean(courseId && lessonId);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [textAnswer, setTextAnswer] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(isLive);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [attempts, setAttempts] = useState<LocalAttempt[]>(() =>
    isLive
      ? []
      : [
          {
            id: "att-1",
            attemptNumber: 1,
            submittedAt: "02/10/2026 14:32",
            status: "pending",
            fileName: "solution_v1.py",
            fileSize: 2457,
            hasFile: false,
            textAnswer: "Implemented binary search with edge case handling for duplicates.",
          },
        ]
  );

  useEffect(() => {
    if (!lessonId || !courseId) return;
    let active = true;
    setIsLoadingHistory(true);
    setErrorMsg(null);
    assignmentsApi
      .listMyLessonSubmissions(lessonId)
      .then((rows) => {
        if (!active) return;
        setAttempts(rows.map(mapSummary));
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Could not load your submission history.");
      })
      .finally(() => {
        if (active) setIsLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, lessonId]);

  const validateAndSelectFile = (file: File) => {
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg(`File "${file.name}" exceeds the 1 MB limit (${formatSize(file.size)}).`);
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndSelectFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      validateAndSelectFile(e.target.files[0]);
    }
  };

  const handleDownloadFile = async (att: LocalAttempt) => {
    if (!att.hasFile) return;
    try {
      const detail = await assignmentsApi.getSubmissionDetail(att.id);
      if (!detail.fileContent) return;
      const a = document.createElement("a");
      a.href = detail.fileContent;
      a.download = detail.fileName || `attempt-${att.attemptNumber}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not download attachment.");
    }
  };

  const handleSubmit = async () => {
    if (!selectedFile && !textAnswer.trim()) {
      setErrorMsg("Please attach a file or type a text answer before submitting.");
      return;
    }
    if (selectedFile && selectedFile.size > MAX_FILE_BYTES) {
      setErrorMsg("Attached file must be 1 MB or smaller.");
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);

    if (isLive && courseId && lessonId) {
      try {
        const fileContent = selectedFile ? await readFileAsDataUrl(selectedFile) : null;
        const created = await assignmentsApi.submitLessonAssignment(lessonId, {
          courseId,
          textAnswer: textAnswer.trim() || null,
          fileName: selectedFile ? selectedFile.name : null,
          fileContent,
        });
        setAttempts((prev) => [mapSummary(created), ...prev]);
        setSelectedFile(null);
        setTextAnswer("");
        if (fileInputRef.current) fileInputRef.current.value = "";
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Could not submit your assignment.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setTimeout(() => {
      const newAttempt: LocalAttempt = {
        id: `att-${Date.now()}`,
        attemptNumber: attempts.length + 1,
        submittedAt: new Date().toISOString(),
        status: "pending",
        fileName: selectedFile ? selectedFile.name : null,
        fileSize: selectedFile ? selectedFile.size : null,
        hasFile: false,
        textAnswer: textAnswer.trim() || null,
      };

      setAttempts((prev) => [newAttempt, ...prev]);
      setSelectedFile(null);
      setTextAnswer("");
      setIsSubmitting(false);
    }, 200);
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {lessonTitle ? `${lessonTitle} - Assignment` : "Lesson Assignment"}
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
            <ClipboardCheck className="h-3 w-3" />
            <span>Manual Instructor Grading</span>
          </span>
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground">
          Submit your written explanation or attach a file for your Instructor to review and grade.
          For automated sandbox code tests, use the <strong>MCQ + Code Lab</strong> tab.
        </p>
      </div>

      {/* Main Submission Card */}
      <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">
            Upload your assignment file or write your solution below. Multiple attempts are saved in your history.
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            <span className="font-semibold text-foreground">Due:</span> {dueDate}
          </p>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50/80 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Drag and Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-colors flex flex-col items-center justify-center gap-2 ${
            isDragging
              ? "border-primary bg-primary/5"
              : "border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/40"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileChange}
            accept=".py,.cpp,.c,.java,.js,.ts,.txt,.md,.pdf,.zip"
            className="hidden"
          />

          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center">
            <UploadCloud className="h-5 w-5" />
          </div>

          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-medium text-foreground">
              Drag and drop your solution file here (.py, .cpp, .md, .pdf, .zip)
            </p>
            <p className="text-[11px] text-muted-foreground">
              Stored for manual instructor review (max 1 MB)
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs mt-1"
            onClick={(e) => {
              e.stopPropagation();
              fileInputRef.current?.click();
            }}
          >
            Browse File
          </Button>
        </div>

        {/* Display selected file pill */}
        {selectedFile && (
          <div className="flex items-center justify-between rounded-md border bg-muted/40 p-2.5 text-xs">
            <div className="flex items-center gap-2 truncate">
              <FileCode className="h-4 w-4 text-primary shrink-0" />
              <span className="font-medium truncate">{selectedFile.name}</span>
              <span className="text-muted-foreground shrink-0">
                ({formatSize(selectedFile.size)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-muted-foreground hover:text-destructive p-1 rounded transition-colors"
              title="Remove file"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Text Answer */}
        <div className="space-y-1.5">
          <label className="text-xs sm:text-sm font-semibold text-foreground">
            Write your text answer
          </label>
          <textarea
            rows={4}
            value={textAnswer}
            onChange={(e) => setTextAnswer(e.target.value)}
            placeholder="Type your solution or text answer here..."
            className="w-full rounded-md border bg-background p-3 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        {/* Submit Button */}
        <div className="flex justify-end pt-1">
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || (!selectedFile && !textAnswer.trim())}
            className="px-5 font-semibold text-xs sm:text-sm"
          >
            {isSubmitting ? "Submitting..." : "Submit Attempt"}
          </Button>
        </div>
      </div>

      {/* Status & Feedback Card */}
      <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-base font-bold text-foreground">Submission History & Feedback</h3>
          <p className="text-xs text-muted-foreground">
            Previous Submissions / Attempts ({attempts.length})
          </p>
        </div>

        {isLoadingHistory ? (
          <p className="text-xs text-muted-foreground py-2">Loading submission history...</p>
        ) : attempts.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2">
            No submissions yet. Submit your first attempt above.
          </p>
        ) : (
          <div className="space-y-2.5">
            {attempts.map((att) => {
              const isGraded = att.status === "graded";
              return (
                <div
                  key={att.id}
                  className="rounded-lg border bg-muted/20 p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-foreground flex items-center gap-1.5">
                      <span>Attempt #{att.attemptNumber}:</span>
                      {isGraded ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>
                            Graded — {att.score ?? 0} / {att.maxScore ?? 100} pts
                          </span>
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          Pending Instructor Grading
                        </span>
                      )}
                    </span>
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      <span>Submitted on {formatTimestamp(att.submittedAt)}</span>
                    </div>
                  </div>

                  {att.fileName && (
                    <div className="flex items-center justify-between gap-2 text-muted-foreground">
                      <div className="flex items-center gap-1.5 truncate">
                        <Paperclip className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          File: <span className="text-foreground font-mono">{att.fileName}</span>
                          {att.fileSize ? ` (${formatSize(att.fileSize)})` : ""}
                        </span>
                      </div>
                      {att.hasFile && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => handleDownloadFile(att)}
                          className="h-6 px-2 text-[11px] gap-1"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download</span>
                        </Button>
                      )}
                    </div>
                  )}

                  {att.textAnswer && (
                    <p className="text-foreground/80 italic pl-2 border-l-2 border-muted-foreground/30 text-[11px] whitespace-pre-wrap">
                      &ldquo;{att.textAnswer}&rdquo;
                    </p>
                  )}

                  {isGraded && att.feedback && (
                    <div className="rounded-md border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30 p-2.5 text-[11px] text-emerald-900 dark:text-emerald-200">
                      <span className="font-semibold">Instructor Feedback: </span>
                      <span>{att.feedback}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

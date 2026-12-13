"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Flag, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiClientError, ReportTargetType, reportsApi } from "@/lib/api";

const REPORT_REASONS = [
  { value: "inappropriate_content", label: "Inappropriate or offensive content" },
  { value: "inaccurate_information", label: "Inaccurate or misleading material" },
  { value: "spam", label: "Spam or self-promotion" },
  { value: "copyright", label: "Copyright or plagiarism violation" },
  { value: "broken_content", label: "Broken links or unreadable content" },
  { value: "other", label: "Other" },
] as const;

export interface ReportContentDialogProps {
  isOpen: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
  onClose: () => void;
  onSubmitted?: () => void;
}

export function ReportContentDialog({
  isOpen,
  targetType,
  targetId,
  targetLabel,
  onClose,
  onSubmitted,
}: ReportContentDialogProps) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0].value);
  const [details, setDetails] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);

  if (!isOpen) return null;

  const targetTypeLabel =
    targetType === "course"
      ? "Course"
      : targetType === "lesson"
        ? "Lesson"
        : "Discussion";

  const handleClose = () => {
    if (isSubmitting) return;
    setErrorMessage(null);
    setIsSubmitted(false);
    setDetails("");
    setReason(REPORT_REASONS[0].value);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmedDetails = details.trim();
    if (reason === "other" && trimmedDetails.length < 10) {
      setErrorMessage(
        "Please provide at least 10 characters explaining the issue."
      );
      return;
    }

    const selectedReasonLabel =
      REPORT_REASONS.find((item) => item.value === reason)?.label ?? reason;

    try {
      setIsSubmitting(true);
      const combinedReason = trimmedDetails
        ? `${selectedReasonLabel} — ${trimmedDetails}`
        : selectedReasonLabel;
      await reportsApi.create({
        targetType,
        targetId,
        reason: combinedReason,
        details: trimmedDetails || undefined,
      });
      setIsSubmitted(true);
      onSubmitted?.();
    } catch (err: unknown) {
      if (err instanceof ApiClientError && err.message) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage(
          "Could not submit your report right now. Please try again."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-content-dialog-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card text-card-foreground shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
              <Flag className="size-4" />
            </div>
            <div>
              <h2
                id="report-content-dialog-title"
                className="text-sm font-semibold text-foreground"
              >
                Report {targetTypeLabel}
              </h2>
              {targetLabel && (
                <p className="line-clamp-1 text-xs text-muted-foreground">
                  {targetLabel}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            aria-label="Close report dialog"
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Body */}
        {isSubmitted ? (
          <div className="space-y-4 p-5 text-center">
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                Report Submitted
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Thank you for helping keep LurnKode safe and accurate. Our
                moderation team will review your report shortly.
              </p>
            </div>
            <div className="pt-2">
              <Button
                type="button"
                size="sm"
                onClick={handleClose}
                className="w-full text-xs"
              >
                Done
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="report-reason"
                className="text-xs font-semibold text-foreground"
              >
                Reason <span className="text-destructive">*</span>
              </label>
              <select
                id="report-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isSubmitting}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:opacity-60"
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="report-details"
                className="text-xs font-semibold text-foreground"
              >
                Additional Details{" "}
                {reason === "other" ? (
                  <span className="text-destructive">*</span>
                ) : (
                  <span className="font-normal text-muted-foreground">
                    (Optional)
                  </span>
                )}
              </label>
              <textarea
                id="report-details"
                rows={4}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                disabled={isSubmitting}
                placeholder="Describe the issue clearly so moderators can investigate..."
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 disabled:opacity-60"
              />
              <p className="text-right text-[11px] text-muted-foreground">
                {details.length}/1000
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleClose}
                disabled={isSubmitting}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={isSubmitting}
                className="gap-1.5 text-xs font-semibold"
              >
                {isSubmitting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Flag className="size-3.5" />
                )}
                <span>{isSubmitting ? "Submitting..." : "Submit Report"}</span>
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

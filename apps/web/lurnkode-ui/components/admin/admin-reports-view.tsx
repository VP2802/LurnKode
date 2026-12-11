"use client";

import { useEffect, useState } from "react";
import { AlertCircle, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import {
  ApiClientError,
  ApiMeta,
  BackendModerationReport,
  ReportStatus,
  reportsApi,
} from "@/lib/api";

const STATUS_OPTIONS: Array<{ label: string; value: ReportStatus | "ALL" }> = [
  { label: "All", value: "ALL" },
  { label: "Pending", value: "pending" },
  { label: "Resolved", value: "resolved" },
  { label: "Dismissed", value: "dismissed" },
];

export function AdminReportsView() {
  const [reports, setReports] = useState<BackendModerationReport[]>([]);
  const [meta, setMeta] = useState<ApiMeta | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<ReportStatus | "ALL">("ALL");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [selectedReport, setSelectedReport] = useState<BackendModerationReport | null>(null);
  const [resolutionNote, setResolutionNote] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let isMounted = true;

    const loadReports = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await reportsApi.list({
          page,
          limit: 10,
          status: statusFilter === "ALL" ? undefined : statusFilter,
        });
        if (isMounted) {
          setReports(res.data);
          setMeta(res.meta);
        }
      } catch (err) {
        if (isMounted) {
          if (err instanceof ApiClientError && err.statusCode === 403) {
            setError("Access denied. Admin role is required to view moderation reports.");
          } else if (err instanceof ApiClientError) {
            setError(err.message || "Failed to load moderation reports.");
          } else {
            setError("Failed to load moderation reports.");
          }
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadReports();

    return () => {
      isMounted = false;
    };
  }, [page, statusFilter, reloadKey]);

  const handleStatusChange = async (
    reportId: string,
    newStatus: ReportStatus,
    note?: string
  ) => {
    setActionError(null);
    setUpdatingId(reportId);
    try {
      const updated = await reportsApi.updateStatus(reportId, {
        status: newStatus,
        ...(note !== undefined ? { resolutionNote: note } : {}),
      });
      setReports((prev) => prev.map((r) => (r.id === reportId ? updated : r)));
      if (selectedReport?.id === reportId) {
        setSelectedReport(updated);
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setActionError(err.message || "Failed to update report status.");
      } else {
        setActionError("Failed to update report status.");
      }
    } finally {
      setUpdatingId(null);
    }
  };

  const totalPages = meta?.totalPages ?? 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === opt.value
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className="size-3.5" />
          Refresh
        </button>
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-16 animate-pulse rounded-md border border-border bg-card"
            />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-5 text-destructive">
          <p className="text-sm font-medium">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
          >
            <RefreshCw className="size-3.5" />
            Retry
          </button>
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No moderation reports found for this filter.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">Target</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {reports.map((report) => (
                <tr key={report.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <span className="font-medium text-foreground">
                      {report.targetType}
                    </span>
                    <div className="text-xs text-muted-foreground">
                      ID: {report.targetId}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-foreground">
                    <p className="line-clamp-2 max-w-md">{report.reason}</p>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Status for report ${report.id}`}
                      value={report.status}
                      disabled={updatingId === report.id}
                      onChange={(e) =>
                        handleStatusChange(report.id, e.target.value as ReportStatus)
                      }
                      className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                    >
                      <option value="pending">Pending</option>
                      <option value="resolved">Resolved</option>
                      <option value="dismissed">Dismissed</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedReport?.id === report.id) {
                          setSelectedReport(null);
                          setResolutionNote("");
                        } else {
                          setSelectedReport(report);
                          setResolutionNote(report.resolutionNote ?? "");
                        }
                      }}
                      className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      {selectedReport?.id === report.id ? "Hide" : "Details"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedReport && (
        <div className="rounded-lg border border-border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">
              Report Details ({selectedReport.id})
            </h3>
            <button
              type="button"
              onClick={() => {
                setSelectedReport(null);
                setResolutionNote("");
              }}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            Target: {selectedReport.targetType} · {selectedReport.targetId}
          </p>
          <p className="text-sm text-foreground">{selectedReport.reason}</p>
          {selectedReport.details && (
            <p className="text-xs text-muted-foreground">
              {selectedReport.details}
            </p>
          )}
          <div className="pt-2 border-t border-border space-y-2">
            <label className="block text-xs font-medium text-muted-foreground">
              Resolution Note
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={resolutionNote}
                onChange={(e) => setResolutionNote(e.target.value)}
                placeholder="Add optional resolution note..."
                className="flex-1 rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                type="button"
                disabled={updatingId === selectedReport.id}
                onClick={() =>
                  handleStatusChange(
                    selectedReport.id,
                    selectedReport.status,
                    resolutionNote.trim() || undefined
                  )
                }
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {updatingId === selectedReport.id ? "Saving..." : "Save Note"}
              </button>
            </div>
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            <ChevronLeft className="size-3.5" />
            Previous
          </button>
          <span className="text-xs text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
          >
            Next
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

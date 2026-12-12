import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonSubmissionCard } from "./lesson-submission-card";

describe("LessonSubmissionCard", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    localStorage.clear();
  });

  it("renders coding assignment, submits code, polls queued -> completed AC, and calls onAssignmentPassed", async () => {
    const passedCalls: boolean[] = [];
    let pollCalls = 0;

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/lessons/l-1/coding-assignment") && method === "GET") {
        return new Response(
          JSON.stringify({
            data: {
              id: "assign-1",
              lessonId: "l-1",
              title: "Sum Two Numbers",
              description: "Print a + b",
              supportedLanguages: ["python", "cpp"],
              starterCode: {
                python: "print(1 + 2)",
                cpp: "#include <iostream>\nint main() { return 0; }",
              },
              timeLimitMs: 1000,
              memoryLimitMb: 256,
              passingScore: 100,
              testCases: [
                {
                  id: "tc-1",
                  assignmentId: "assign-1",
                  input: "1 2",
                  expectedOutput: "3",
                  isHidden: false,
                  points: 100,
                  orderIndex: 1,
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/v1/coding-assignments/assign-1/submissions/me")) {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/api/v1/coding-assignments/assign-1/submissions") && method === "POST") {
        return new Response(
          JSON.stringify({
            data: {
              id: "sub-1",
              jobId: "job-1",
              assignmentId: "assign-1",
              lessonId: "l-1",
              learnerId: "u-1",
              language: "python",
              sourceCode: "print(1 + 2)",
              status: "queued",
              score: 0,
              maxScore: 100,
              passedCount: 0,
              totalCount: 1,
              passed: false,
              submittedAt: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 202, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/v1/judge/jobs/job-1")) {
        pollCalls += 1;
        return new Response(
          JSON.stringify({
            data: {
              jobId: "job-1",
              submissionId: "sub-1",
              assignmentId: "assign-1",
              status: "completed",
              verdict: "accepted",
              score: 100,
              maxScore: 100,
              passedCount: 1,
              totalCount: 1,
              passed: true,
              testCaseResults: [
                {
                  testCaseId: "tc-1",
                  passed: true,
                  status: "accepted",
                  executionTimeMs: 18,
                  memoryUsedKb: 4096,
                  isHidden: false,
                },
              ],
              createdAt: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ data: null }), { status: 404 });
    }) as unknown as typeof fetch;

    render(
      <LessonSubmissionCard
        lessonId="l-1"
        lessonTitle="Intro to Python"
        onAssignmentPassed={(passed) => passedCalls.push(passed)}
      />
    );

    expect(await screen.findByText("Sum Two Numbers")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /submit code/i }));

    await waitFor(
      () => {
        expect(pollCalls).toBeGreaterThanOrEqual(1);
        expect(passedCalls).toEqual([true]);
      },
      { timeout: 3000 }
    );

    expect(await screen.findByText(/Accepted/i)).toBeInTheDocument();
  });

  it("shows error state and allows retry when assignment fails to load", async () => {
    let calls = 0;

    globalThis.fetch = mock(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            error: { code: "JUDGE_UNAVAILABLE", message: "Sandbox offline" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ data: null }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    render(
      <LessonSubmissionCard lessonId="l-1" lessonTitle="Intro to Python" />
    );

    expect(await screen.findByText("Sandbox offline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => {
      expect(calls).toBeGreaterThanOrEqual(2);
    });
  });
});

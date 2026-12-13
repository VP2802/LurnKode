import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonSubmissionCard } from "./lesson-submission-card";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
});

describe("LessonSubmissionCard", () => {
  test("renders Manual Instructor Grading badge, previous submissions, and disables Submit Attempt when empty", () => {
    render(<LessonSubmissionCard lessonTitle="Binary Search Lab" />);

    expect(screen.getByText(/Manual Instructor Grading/i)).toBeTruthy();
    expect(screen.getByText(/Submission History & Feedback/i)).toBeTruthy();
    expect(screen.getByText(/solution_v1\.py/i)).toBeTruthy();

    const submitBtn = screen.getByRole("button", { name: /Submit Attempt/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(true);
  });

  test("submits a text answer in local mode and appends a new Attempt #2 to history", async () => {
    render(<LessonSubmissionCard lessonTitle="Binary Search Lab" />);

    const textarea = screen.getByPlaceholderText(/Type your solution or text answer here/i);
    fireEvent.change(textarea, { target: { value: "Implemented O(log n) iterative search." } });

    const submitBtn = screen.getByRole("button", { name: /Submit Attempt/i }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Attempt #2/i)).toBeTruthy();
      expect(screen.getByText(/Implemented O\(log n\) iterative search\./i)).toBeTruthy();
    });
  });

  test("loads multi-attempt history & instructor feedback from M3 API and submits new attempt", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.includes("/manual-submissions/lessons/l1/me") && method === "GET") {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: "sub-1",
                courseId: "c1",
                lessonId: "l1",
                learnerId: "u1",
                attemptNumber: 1,
                textAnswer: "Initial proof",
                fileName: null,
                fileSize: null,
                hasFile: false,
                status: "graded",
                score: 85,
                maxScore: 100,
                feedback: "Good work, add edge cases.",
                gradedBy: "inst-1",
                gradedAt: "2026-12-12T10:00:00.000Z",
                submittedAt: "2026-12-12T09:00:00.000Z",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/manual-submissions/lessons/l1") && method === "POST") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: "sub-2",
              courseId: "c1",
              lessonId: "l1",
              learnerId: "u1",
              attemptNumber: 2,
              textAnswer: "Revised proof with edge cases",
              fileName: null,
              fileSize: null,
              hasFile: false,
              status: "pending",
              score: null,
              maxScore: 100,
              feedback: null,
              gradedBy: null,
              gradedAt: null,
              submittedAt: "2026-12-12T10:30:00.000Z",
            },
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    render(<LessonSubmissionCard courseId="c1" lessonId="l1" lessonTitle="Big-O Proof" />);

    await waitFor(() => {
      expect(screen.getByText(/Graded — 85 \/ 100 pts/i)).toBeTruthy();
      expect(screen.getByText(/Good work, add edge cases\./i)).toBeTruthy();
    });

    const textarea = screen.getByPlaceholderText(/Type your solution or text answer here/i);
    fireEvent.change(textarea, { target: { value: "Revised proof with edge cases" } });
    fireEvent.click(screen.getByRole("button", { name: /Submit Attempt/i }));

    await waitFor(() => {
      expect(screen.getByText(/Attempt #2/i)).toBeTruthy();
      expect(screen.getByText(/Revised proof with edge cases/i)).toBeTruthy();
    });
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonQuizCard } from "./lesson-quiz-card";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  window.sessionStorage.clear();
});

describe("LessonQuizCard", () => {
  test("loads live M3 MCQ quiz, allows answering & submitting, and invokes onQuizCompleted", async () => {
    let completedPassed = false;
    const startedAt = new Date(Date.now() - 120_000).toISOString(); // 2 minutes elapsed

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.includes("/learner/assessments/course/c1")) {
        return new Response(
          JSON.stringify([{ id: "asm-1", courseId: "c1", title: "Big-O Quiz", status: "published", timeLimitSec: 1800, maxAttempts: 3 }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/assessments/asm-1")) {
        return new Response(
          JSON.stringify({
            id: "asm-1",
            courseId: "c1",
            title: "Big-O Quiz",
            timeLimitSec: 1800,
            maxAttempts: 3,
            items: [
              {
                id: "q1",
                assessmentId: "asm-1",
                type: "mcq",
                title: "Binary Search",
                prompt: "Worst-case complexity of binary search?",
                points: 5,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "single",
                  options: [
                    { id: "opt-1", text: "O(1)" },
                    { id: "opt-2", text: "O(log n)" },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/active-attempt")) {
        return new Response(JSON.stringify(null), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/attempts") && method === "POST") {
        return new Response(
          JSON.stringify({
            attempt: { id: "att-1", assessmentId: "asm-1", userId: "u1", status: "in_progress", score: 0, maxScore: 5, startedAt },
            items: [
              {
                id: "q1",
                assessmentId: "asm-1",
                type: "mcq",
                title: "Binary Search",
                prompt: "Worst-case complexity of binary search?",
                points: 5,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "single",
                  options: [
                    { id: "opt-1", text: "O(1)" },
                    { id: "opt-2", text: "O(log n)" },
                  ],
                },
              },
            ],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/answers") && method === "POST") {
        return new Response(
          JSON.stringify({ itemId: "q1", score: 5, maxScore: 5, isCorrect: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/finish") && method === "POST") {
        return new Response(
          JSON.stringify({ id: "att-1", assessmentId: "asm-1", userId: "u1", status: "completed", score: 5, maxScore: 5, startedAt }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    render(
      <LessonQuizCard
        courseId="c1"
        lessonId="l1"
        lessonTitle="Big-O"
        onQuizCompleted={(passed) => {
          completedPassed = passed;
        }}
      />,
    );

    const startBtn = await screen.findByRole("button", { name: /Start Quiz/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByText(/Worst-case complexity of binary search\?/i)).toBeTruthy();
      // Anti-cheat timer should reflect ~28:00 remaining, NOT 30:00
      expect(screen.queryByText("30:00")).toBeNull();
    });

    fireEvent.click(screen.getByText("O(log n)"));
    fireEvent.click(screen.getByRole("button", { name: /Submit Quiz/i }));

    await waitFor(() => {
      expect(screen.getByText(/Result: PASSED/i)).toBeTruthy();
      expect(completedPassed).toBe(true);
    });
  });

  test("shows clear alert on 409 ATTEMPT_LIMIT_REACHED instead of failing silently", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.includes("/learner/assessments/course/c1")) {
        return new Response(
          JSON.stringify([{ id: "asm-1", courseId: "c1", title: "Big-O Quiz", status: "published", timeLimitSec: 1800, maxAttempts: 3 }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/assessments/asm-1")) {
        return new Response(
          JSON.stringify({ id: "asm-1", courseId: "c1", title: "Big-O Quiz", timeLimitSec: 1800, maxAttempts: 3, items: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/active-attempt")) {
        return new Response(JSON.stringify(null), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/attempts") && method === "POST") {
        return new Response(
          JSON.stringify({ error: { code: "ATTEMPT_LIMIT_REACHED", message: "Maximum attempt limit (3) reached" } }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    render(<LessonQuizCard courseId="c1" lessonId="l1" lessonTitle="Big-O" />);

    const startBtn = await screen.findByRole("button", { name: /Start Quiz/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Maximum attempt limit");
    });
  });
});

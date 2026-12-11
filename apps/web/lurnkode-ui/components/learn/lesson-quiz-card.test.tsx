import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonQuizCard } from "./lesson-quiz-card";

describe("LessonQuizCard", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    localStorage.clear();
  });

  it("loads MCQ quiz, allows answering & submitting, and invokes onQuizCompleted", async () => {
    const completedResults: boolean[] = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.endsWith("/api/v1/lessons/l-1/quiz") && method === "GET") {
        return new Response(
          JSON.stringify({
            data: {
              lessonId: "l-1",
              passingScore: 70,
              totalPoints: 10,
              questions: [
                {
                  id: "q-1",
                  lessonId: "l-1",
                  question: "What is the time complexity of binary search?",
                  options: ["O(n)", "O(log n)"],
                  orderIndex: 1,
                  points: 10,
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/v1/lessons/l-1/quiz/attempts/me") && method === "GET") {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/api/v1/lessons/l-1/quiz/attempts") && method === "POST") {
        return new Response(
          JSON.stringify({
            data: {
              id: "att-1",
              lessonId: "l-1",
              learnerId: "u-1",
              score: 10,
              maxScore: 10,
              percentage: 100,
              passed: true,
              answers: [
                {
                  questionId: "q-1",
                  selectedOptionIndex: 1,
                  correctOptionIndex: 1,
                  isCorrect: true,
                  pointsEarned: 10,
                  explanation: "Halving the search space takes log2(n) steps.",
                },
              ],
              submittedAt: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ data: null }), { status: 404 });
    }) as unknown as typeof fetch;

    render(
      <LessonQuizCard
        courseId="c-1"
        lessonId="l-1"
        lessonTitle="Binary Search"
        onQuizCompleted={(passed) => completedResults.push(passed)}
      />
    );

    const startBtn = await screen.findByRole("button", { name: /start quiz/i });
    fireEvent.click(startBtn);

    expect(
      await screen.findByText("What is the time complexity of binary search?")
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText("O(log n)"));
    fireEvent.click(screen.getByRole("button", { name: /submit quiz/i }));

    await waitFor(() => {
      expect(completedResults).toEqual([true]);
    });
    expect(screen.getByText(/100%/)).toBeInTheDocument();
  });

  it("handles SEQUENTIAL_PREREQUISITE_FAILED and error retry", async () => {
    const blockedMessages: string[] = [];
    let attemptCount = 0;

    globalThis.fetch = mock(async () => {
      attemptCount += 1;
      if (attemptCount === 1) {
        return new Response(
          JSON.stringify({
            error: { code: "SERVICE_UNAVAILABLE", message: "Quiz service down" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          error: {
            code: "SEQUENTIAL_PREREQUISITE_FAILED",
            message: "Complete Lesson 1 first",
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    render(
      <LessonQuizCard
        courseId="c-1"
        lessonId="l-2"
        lessonTitle="Lesson 2"
        onSequentialBlocked={(msg) => blockedMessages.push(msg)}
      />
    );

    expect(await screen.findByText("Quiz service down")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByText("Complete Lesson 1 first")).toBeInTheDocument();
    expect(blockedMessages).toEqual(["Complete Lesson 1 first"]);
  });
});

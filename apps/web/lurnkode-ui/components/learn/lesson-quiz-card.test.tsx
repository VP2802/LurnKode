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

  test("survives transient 429 during polling without marking quiz Failed and renders final AC verdict", async () => {
    const startedAt = new Date().toISOString();
    let pollCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.includes("/learner/assessments/course/c1")) {
        return new Response(
          JSON.stringify([{ id: "asm-code", courseId: "c1", title: "Code Quiz", status: "published", timeLimitSec: 1800, maxAttempts: 3 }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/assessments/asm-code")) {
        return new Response(
          JSON.stringify({
            id: "asm-code",
            courseId: "c1",
            title: "Code Quiz",
            timeLimitSec: 1800,
            maxAttempts: 3,
            items: [
              {
                id: "q-code",
                assessmentId: "asm-code",
                type: "programming",
                title: "Sum",
                prompt: "Print sum of two numbers",
                points: 10,
                sortOrder: 1,
                programmingPayload: {
                  language: "python",
                  starterCode: "print(sum(map(int, input().split())))",
                  sampleTestCases: [],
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
            attempt: { id: "att-code", assessmentId: "asm-code", userId: "u1", status: "in_progress", score: 0, maxScore: 10, startedAt },
            items: [
              {
                id: "q-code",
                assessmentId: "asm-code",
                type: "programming",
                title: "Sum",
                prompt: "Print sum of two numbers",
                points: 10,
                sortOrder: 1,
                programmingPayload: {
                  language: "python",
                  starterCode: "print(sum(map(int, input().split())))",
                  sampleTestCases: [],
                },
              },
            ],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/code-submissions") && method === "POST") {
        return new Response(
          JSON.stringify({ id: "sub-1", judgeJobId: "job-1", status: "queued" }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/finish") && method === "POST") {
        return new Response(
          JSON.stringify({ id: "att-code", assessmentId: "asm-code", userId: "u1", status: "grading", score: 0, maxScore: 10, startedAt }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/attempts/att-code") && method === "GET") {
        pollCalls += 1;
        if (pollCalls === 1) {
          return new Response(
            JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too Many Requests" } }),
            { status: 429, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            attempt: { id: "att-code", assessmentId: "asm-code", userId: "u1", status: "completed", score: 10, maxScore: 10, startedAt },
            answers: [],
            codeSubmissions: [
              {
                id: "sub-1",
                itemId: "q-code",
                status: "judged",
                finalStatus: "AC",
                score: 10,
                maxScore: 10,
                executionMs: 18,
                testResults: [
                  {
                    testCaseId: "pub-1",
                    visibility: "public",
                    status: "AC",
                    executionMs: 8,
                    input: "2 3",
                    expectedOutput: "5",
                    actualOutput: "5",
                  },
                  {
                    testCaseId: "hid-1",
                    visibility: "hidden",
                    status: "AC",
                    executionMs: 10,
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    render(<LessonQuizCard courseId="c1" lessonId="l1" lessonTitle="Code Lab" />);

    const startBtn = await screen.findByRole("button", { name: /Start Quiz/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(screen.getByText(/Print sum of two numbers/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Submit Quiz/i }));

    await waitFor(
      () => {
        expect(screen.getByText(/Result: PASSED/i)).toBeTruthy();
        expect(screen.getByText(/Judge Verdict: AC/i)).toBeTruthy();
        expect(screen.getByText(/Test Case Breakdown/i)).toBeTruthy();
        expect(screen.getByText(/2 \/ 2 passed/i)).toBeTruthy();
        expect(screen.getByText(/Hidden test case — input & expected output are protected/i)).toBeTruthy();
      },
      { timeout: 10_000 },
    );
    expect(pollCalls).toBe(2);
  }, 12_000);

  test("shows 'Resume Quiz' button and notice when an in_progress attempt exists on reload", async () => {
    const startedAt = new Date(Date.now() - 120_000).toISOString();
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/learner/assessments/course/")) {
        return new Response(
          JSON.stringify([
            {
              id: "asm-resume",
              courseId: "c1",
              title: "Resume Quiz Test",
              status: "published",
              timeLimitSec: 1800,
              maxAttempts: 3,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/assessments/asm-resume")) {
        return new Response(
          JSON.stringify({
            id: "asm-resume",
            courseId: "c1",
            title: "Resume Quiz Test",
            status: "published",
            timeLimitSec: 1800,
            maxAttempts: 3,
            items: [
              {
                id: "q-res-1",
                assessmentId: "asm-resume",
                type: "mcq",
                title: "Q1",
                prompt: "Pick the right complexity",
                points: 10,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "single",
                  options: [
                    { id: "o1", text: "O(1)" },
                    { id: "o2", text: "O(log n)" },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/active-attempt")) {
        return new Response(
          JSON.stringify({
            attempt: {
              id: "att-active-1",
              assessmentId: "asm-resume",
              userId: "u1",
              status: "in_progress",
              score: 0,
              maxScore: 10,
              startedAt,
            },
            items: [
              {
                id: "q-res-1",
                assessmentId: "asm-resume",
                type: "mcq",
                title: "Q1",
                prompt: "Pick the right complexity",
                points: 10,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "single",
                  options: [
                    { id: "o1", text: "O(1)" },
                    { id: "o2", text: "O(log n)" },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    render(<LessonQuizCard courseId="c1" lessonId="l1" lessonTitle="Resume Test" />);

    const resumeBtn = await screen.findByRole("button", { name: /Resume Quiz/i });
    expect(resumeBtn).toBeTruthy();
    expect(screen.getByText(/in-progress attempt/i)).toBeTruthy();
  });

  test("runs 'Run Sample Tests' pre-check (CE compiler error -> AC pass) and renders 'Partially Correct' for MCQ & Code Lab", async () => {
    const startedAt = new Date().toISOString();
    let precheckCall = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();

      if (url.includes("/learner/assessments/course/")) {
        return new Response(
          JSON.stringify([
            {
              id: "asm-pre",
              courseId: "c1",
              title: "Precheck & Partial Lab",
              status: "published",
              timeLimitSec: 1800,
              maxAttempts: 3,
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/assessments/asm-pre")) {
        return new Response(
          JSON.stringify({
            id: "asm-pre",
            courseId: "c1",
            title: "Precheck & Partial Lab",
            status: "published",
            timeLimitSec: 1800,
            maxAttempts: 3,
            items: [
              {
                id: "q-mcq",
                assessmentId: "asm-pre",
                type: "mcq",
                title: "DP",
                prompt: "Select DP properties",
                points: 5,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "multiple",
                  options: [
                    { id: "m1", text: "Optimal Substructure" },
                    { id: "m2", text: "Overlapping Subproblems" },
                  ],
                },
              },
              {
                id: "q-cpp",
                assessmentId: "asm-pre",
                type: "programming",
                title: "ModPow",
                prompt: "Print (a^b) mod m",
                points: 10,
                sortOrder: 2,
                programmingPayload: {
                  language: "cpp",
                  starterCode: "#include <iostream>\nint main(){return 0;}",
                  sampleTestCases: [{ id: "pub-1", input: "2 10 1000", expectedOutput: "24" }],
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
            attempt: { id: "att-pre", assessmentId: "asm-pre", userId: "u1", status: "in_progress", score: 0, maxScore: 15, startedAt },
            items: [
              {
                id: "q-mcq",
                assessmentId: "asm-pre",
                type: "mcq",
                title: "DP",
                prompt: "Select DP properties",
                points: 5,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "multiple",
                  options: [
                    { id: "m1", text: "Optimal Substructure" },
                    { id: "m2", text: "Overlapping Subproblems" },
                  ],
                },
              },
              {
                id: "q-cpp",
                assessmentId: "asm-pre",
                type: "programming",
                title: "ModPow",
                prompt: "Print (a^b) mod m",
                points: 10,
                sortOrder: 2,
                programmingPayload: {
                  language: "cpp",
                  starterCode: "#include <iostream>\nint main(){return 0;}",
                  sampleTestCases: [{ id: "pub-1", input: "2 10 1000", expectedOutput: "24" }],
                },
              },
            ],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/precheck") && method === "POST") {
        precheckCall += 1;
        if (precheckCall === 1) {
          return new Response(
            JSON.stringify({
              precheckId: "pre-ce",
              attemptId: "att-pre",
              itemId: "q-cpp",
              language: "cpp",
              status: "completed",
              verdict: "CE",
              compileMessage: "error: expected ';' before '}' token",
              errorMessage: null,
              executionMs: 0,
              passedTests: 0,
              totalTests: 1,
              testResults: [],
            }),
            { status: 202, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            precheckId: "pre-ac",
            attemptId: "att-pre",
            itemId: "q-cpp",
            language: "cpp",
            status: "completed",
            verdict: "AC",
            compileMessage: null,
            errorMessage: null,
            executionMs: 12,
            passedTests: 1,
            totalTests: 1,
            testResults: [
              { testCaseId: "pub-1", status: "AC", executionMs: 12, input: "2 10 1000", expectedOutput: "24", actualOutput: "24" },
            ],
          }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/answers") && method === "POST") {
        return new Response(
          JSON.stringify({ itemId: "q-mcq", score: 2.5, maxScore: 5, status: "partially_correct" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/code-submissions") && method === "POST") {
        return new Response(
          JSON.stringify({ id: "sub-p", judgeJobId: "j-p", status: "queued" }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/finish") && method === "POST") {
        return new Response(
          JSON.stringify({ id: "att-pre", assessmentId: "asm-pre", userId: "u1", status: "completed", score: 7.5, maxScore: 15, startedAt }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/learner/attempts/att-pre") && method === "GET") {
        return new Response(
          JSON.stringify({
            attempt: { id: "att-pre", assessmentId: "asm-pre", userId: "u1", status: "completed", score: 7.5, maxScore: 15, startedAt },
            answers: [],
            codeSubmissions: [
              {
                id: "sub-p",
                itemId: "q-cpp",
                status: "judged",
                finalStatus: "WA",
                score: 5,
                maxScore: 10,
                executionMs: 22,
                testResults: [
                  { testCaseId: "pub-1", visibility: "public", status: "AC", executionMs: 10, input: "2 10 1000", expectedOutput: "24", actualOutput: "24" },
                  { testCaseId: "hid-1", visibility: "hidden", status: "WA", executionMs: 12 },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    render(<LessonQuizCard courseId="c1" lessonId="l1" lessonTitle="Precheck Lab" />);
    fireEvent.click(await screen.findByRole("button", { name: /Start Quiz/i }));

    // Select 1 of 2 MCQ options (partially correct)
    fireEvent.click(await screen.findByText(/Optimal Substructure/i));
    fireEvent.click(screen.getByRole("button", { name: /^Next$/i }));

    // Run Sample Tests #1 -> CE compiler error
    const runBtn = await screen.findByRole("button", { name: /Run Sample Tests/i });
    fireEvent.click(runBtn);
    await waitFor(() => {
      expect(screen.getByText(/Sample Pre-Check: Compilation Error/i)).toBeTruthy();
      expect(screen.getByText(/expected ';' before '}' token/i)).toBeTruthy();
    });

    // Run Sample Tests #2 -> AC pass
    fireEvent.click(screen.getByRole("button", { name: /Run Sample Tests/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sample Pre-Check Passed \(1\/1 sample tests\)/i)).toBeTruthy();
    });

    // Submit Quiz -> verify BOTH MCQ and Code Lab show "Partially Correct"
    fireEvent.click(screen.getByRole("button", { name: /Submit Quiz/i }));
    await waitFor(() => {
      expect(screen.getByText(/Question 1: Partially Correct/i)).toBeTruthy();
      expect(screen.getByText(/Question 2: Partially Correct/i)).toBeTruthy();
      expect(screen.getByText(/Automated Code Evaluation Partially Passed \(1\/2 test cases passed\)/i)).toBeTruthy();
    });
  });
});

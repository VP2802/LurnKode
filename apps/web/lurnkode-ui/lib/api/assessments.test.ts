import { afterEach, describe, expect, test } from "bun:test";
import { assessmentsApi } from "./assessments";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("api/assessments", () => {
  test("lists course assessments, starts/resumes attempts, and grades MCQ + code submissions", async () => {
    const calledUrls: string[] = [];

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      calledUrls.push(url);

      if (url.includes("/learner/assessments/course/")) {
        return new Response(
          JSON.stringify([{ id: "asm-1", courseId: "c1", title: "Lab 1", status: "published" }]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/active-attempt")) {
        return new Response(JSON.stringify(null), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.endsWith("/attempts")) {
        return new Response(
          JSON.stringify({
            attempt: { id: "att-1", assessmentId: "asm-1", userId: "u1", status: "in_progress", score: 0, maxScore: 20, startedAt: new Date().toISOString() },
            items: [],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/answers")) {
        return new Response(
          JSON.stringify({ itemId: "q1", score: 5, maxScore: 5, isCorrect: true }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/code-submissions")) {
        return new Response(
          JSON.stringify({ id: "sub-1", attemptId: "att-1", itemId: "q2", language: "python", status: "queued", judgeJobId: "job-1" }),
          { status: 202, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/finish")) {
        return new Response(
          JSON.stringify({ id: "att-1", assessmentId: "asm-1", userId: "u1", status: "completed", score: 20, maxScore: 20, startedAt: new Date().toISOString() }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      // Flat M3 GET /learner/attempts/:id response
      return new Response(
        JSON.stringify({
          id: "att-1",
          assessmentId: "asm-1",
          userId: "u1",
          status: "completed",
          score: 20,
          maxScore: 20,
          startedAt: new Date().toISOString(),
          codeSubmissions: [{ id: "sub-1", itemId: "q2", language: "python", status: "completed", finalStatus: "AC", score: 15, maxScore: 15 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const summary = await assessmentsApi.getByCourse("c1");
    expect(summary?.id).toBe("asm-1");

    const started = await assessmentsApi.startAttempt("asm-1");
    expect(started.attempt.id).toBe("att-1");

    const mcq = await assessmentsApi.submitMcq("att-1", "q1", ["opt-2"]);
    expect(mcq.isCorrect).toBe(true);

    const code = await assessmentsApi.submitCode("att-1", "q2", "python", "print(1)");
    expect(code.status).toBe("queued");

    const finished = await assessmentsApi.finishAttempt("att-1");
    expect(finished.score).toBe(20);

    const detail = await assessmentsApi.getAttempt("att-1");
    expect(detail.attempt.id).toBe("att-1");
    expect(detail.codeSubmissions?.[0]?.finalStatus).toBe("AC");
    expect(calledUrls.some((u) => u.includes("/api/v1/assessments/learner/assessments/course/c1"))).toBe(true);
  });

  test("resumes an existing in_progress attempt cleanly via active-attempt without triggering 409", async () => {
    let postAttemptsCalled = false;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/active-attempt")) {
        return new Response(
          JSON.stringify({
            attempt: { id: "att-existing", assessmentId: "asm-1", userId: "u1", status: "in_progress", score: 0, maxScore: 20, startedAt: "2026-12-12T10:00:00.000Z" },
            items: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (init?.method === "POST" && url.endsWith("/attempts")) {
        postAttemptsCalled = true;
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as unknown as typeof fetch;

    const resumed = await assessmentsApi.startAttempt("asm-1");
    expect(resumed.attempt.id).toBe("att-existing");
    expect(postAttemptsCalled).toBe(false);
  });
});

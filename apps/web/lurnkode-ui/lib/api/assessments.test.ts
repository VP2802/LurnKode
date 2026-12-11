import { afterEach, describe, expect, it, mock } from "bun:test";
import { assessmentsApi } from "./assessments";

describe("api/assessments", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("handles MCQ quiz fetch, submit, and attempts endpoints", async () => {
    const urls: string[] = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ data: { lessonId: "l1", questions: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    await assessmentsApi.getLessonQuiz("l1");
    await assessmentsApi.submitQuizAttempt("l1", {
      answers: [{ questionId: "q1", selectedOptionIndex: 1 }],
    });
    await assessmentsApi.listMyQuizAttempts("l1");

    expect(urls).toEqual([
      "/api/backend/api/v1/lessons/l1/quiz",
      "/api/backend/api/v1/lessons/l1/quiz/attempts",
      "/api/backend/api/v1/lessons/l1/quiz/attempts/me",
    ]);
  });

  it("handles coding assignment, sandbox submission, judge job polling, and paginated submissions", async () => {
    const urls: string[] = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(
        JSON.stringify({
          data: [],
          meta: { page: 1, limit: 10, totalItems: 0, totalPages: 1 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    await assessmentsApi.getLessonCodingAssignment("l1");
    await assessmentsApi.runSampleCode("a1", {
      language: "python",
      sourceCode: "print(1)",
    });
    await assessmentsApi.submitCode("a1", {
      language: "cpp",
      sourceCode: "int main() {}",
    });
    await assessmentsApi.getJudgeJobStatus("job-1");
    const listRes = await assessmentsApi.listCourseSubmissions("c1", {
      page: 1,
      limit: 10,
      type: "coding",
    });

    expect(listRes.meta?.totalPages).toBe(1);
    expect(urls).toEqual([
      "/api/backend/api/v1/lessons/l1/coding-assignment",
      "/api/backend/api/v1/coding-assignments/a1/run",
      "/api/backend/api/v1/coding-assignments/a1/submissions",
      "/api/backend/api/v1/judge/jobs/job-1",
      "/api/backend/api/v1/courses/c1/submissions?page=1&limit=10&type=coding",
    ]);
  });
});

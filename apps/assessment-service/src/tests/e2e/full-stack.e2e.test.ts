/**
 * @file tests/e2e/full-stack.e2e.test.ts
 * @description Live cross-module End-to-End test: M1 (Auth/JWKS/Gateway) + M2 (Courses/Enrollments)
 * + M3 (Assessment Service on PostgreSQL) + M6 (Judge Service Docker Sandboxes).
 *
 * Uses REAL M1 RS256 Bearer tokens (no gateway header shortcut, no M2 dev-fallback, no fake-judge).
 * Skipped unless `LIVE_E2E=1` is set:
 *   bun run test:e2e
 */

import { describe, expect, it } from "vitest";
import postgres from "postgres";

const RUN_LIVE = process.env.LIVE_E2E === "1";
const M1_URL = (process.env.M1_E2E_URL ?? "http://localhost:8000").replace(/\/+$/, "");
const M3_URL = (process.env.M3_E2E_URL ?? "http://localhost:4003").replace(/\/+$/, "");
const M6_URL = (process.env.JUDGE_E2E_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const M1_DB_URL =
  process.env.M1_DATABASE_URL ??
  "postgresql://lurnkode_user:lurnkode_password@localhost:5432/lurnkode_db";

const describeLive = RUN_LIVE ? describe : describe.skip;

interface AuthSession {
  userId: string;
  email: string;
  role: string;
  accessToken: string;
}

async function apiJson<T = any>(
  url: string,
  init: RequestInit & { token?: string } = {}
): Promise<{ status: number; body: T }> {
  const { token, headers, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    headers: {
      accept: "application/json",
      ...(rest.body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  });
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // keep text
  }
  return { status: res.status, body: body as T };
}

async function registerLearner(prefix: string): Promise<AuthSession> {
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `${prefix}-${suffix}@m3-e2e.test`;
  const password = `StrongPass!${suffix}9`;
  const res = await apiJson<{
    success: boolean;
    data: { userId: string; role: string; accessToken: string };
  }>(`${M1_URL}/api/v1/auth/register`, {
    method: "POST",
    body: JSON.stringify({ email, password, fullName: `E2E ${prefix} ${suffix}` }),
  });
  expect(res.status).toBe(201);
  return {
    userId: res.body.data.userId,
    email,
    role: res.body.data.role,
    accessToken: res.body.data.accessToken,
  };
}

/**
 * Registers a fresh test user on M1, promotes them to Instructor in the local dev M1 DB,
 * and logs in through M1 so M1 issues a genuine RS256 Instructor JWT.
 */
async function provisionInstructor(prefix: string): Promise<AuthSession> {
  const suffix = crypto.randomUUID().slice(0, 8);
  const email = `${prefix}-${suffix}@m3-e2e.test`;
  const password = `StrongPass!${suffix}9`;

  const reg = await apiJson<{ success: boolean; data: { userId: string } }>(
    `${M1_URL}/api/v1/auth/register`,
    {
      method: "POST",
      body: JSON.stringify({ email, password, fullName: `E2E Instructor ${suffix}` }),
    }
  );
  expect(reg.status).toBe(201);
  const userId = reg.body.data.userId;

  const sql = postgres(M1_DB_URL, { max: 1, onnotice: () => {} });
  try {
    await sql`UPDATE users SET role = 'Instructor' WHERE id = ${userId}::uuid`;
    await sql`INSERT INTO instructors (id) VALUES (${userId}::uuid) ON CONFLICT (id) DO NOTHING`;
  } finally {
    await sql.end({ timeout: 5 });
  }

  const login = await apiJson<{
    success: boolean;
    data: { userId: string; role: string; accessToken: string };
  }>(`${M1_URL}/api/v1/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  expect(login.status).toBe(200);
  expect(login.body.data.role).toBe("Instructor");
  return {
    userId: login.body.data.userId,
    email,
    role: login.body.data.role,
    accessToken: login.body.data.accessToken,
  };
}

async function pollAttemptCompleted(
  attemptId: string,
  token: string,
  timeoutMs = 30_000
): Promise<{
  id: string;
  status: string;
  score: number;
  maxScore: number;
  answers: Array<{ itemId: string; score: number; status: string }>;
  codeSubmissions: Array<{
    id: string;
    itemId: string;
    language: string;
    status: string;
    finalStatus: string | null;
    score: number;
    maxScore: number;
    judgeJobId: string | null;
  }>;
}> {
  const deadline = Date.now() + timeoutMs;
  let lastBody: any = null;
  while (Date.now() < deadline) {
    const res = await apiJson(`${M3_URL}/learner/attempts/${attemptId}`, { token });
    expect(res.status).toBe(200);
    lastBody = res.body;
    if (lastBody.status === "completed" || lastBody.status === "failed") {
      return lastBody;
    }
    await Bun.sleep(250);
  }
  throw new Error(
    `Timed out waiting for attempt ${attemptId} to complete. Last state: ${JSON.stringify(lastBody)}`
  );
}

describeLive("Live Full-Stack E2E: M1 + M2 + M3 (PostgreSQL) + M6 (Docker Sandboxes)", () => {
  it("verifies all live services are ready (M1 JWKS, M3 Postgres, M6 Judge)", async () => {
    const [m1Health, m1Jwks, m3Ready, m6Ready] = await Promise.all([
      apiJson(`${M1_URL}/health`),
      apiJson(`${M1_URL}/.well-known/jwks.json`),
      apiJson(`${M3_URL}/health/ready`),
      apiJson(`${M6_URL}/ready`),
    ]);

    expect(m1Health.status).toBe(200);
    expect(m1Jwks.status).toBe(200);
    expect(m3Ready.status).toBe(200);
    expect(m3Ready.body).toMatchObject({
      status: "ready",
      storage: "postgres",
      database: "connected",
    });
    expect(m6Ready.status).toBe(200);
  });

  it("enforces real M1 JWT + M2 ownership/enrollment and grades MCQ + Python AC + C++ AC end-to-end", async () => {
    const owner = await provisionInstructor("m3-owner");
    const otherInstructor = await provisionInstructor("m3-other");
    const enrolledLearner = await registerLearner("m3-enrolled");
    const unenrolledLearner = await registerLearner("m3-stranger");

    // 1. Owner creates and publishes a real course on M2
    const createCourse = await apiJson<{ success: boolean; data: { id: string } }>(
      `${M1_URL}/api/v1/courses`,
      {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          title: `M3 Live E2E Course ${crypto.randomUUID().slice(0, 6)}`,
          description: "End-to-end M1+M2+M3+M6 verification course",
        }),
      }
    );
    expect(createCourse.status).toBe(201);
    const courseId = createCourse.body.data.id;

    const pubCourse = await apiJson(`${M1_URL}/api/v1/courses/${courseId}`, {
      method: "PATCH",
      token: owner.accessToken,
      body: JSON.stringify({ status: "published" }),
    });
    expect(pubCourse.status).toBe(200);

    // 2. Non-owning instructor is rejected by M3 via real M2 course ownership check (no fallback!)
    const unauthorizedAuthor = await apiJson(`${M3_URL}/instructor/assessments`, {
      method: "POST",
      token: otherInstructor.accessToken,
      body: JSON.stringify({ courseId, title: "Unauthorized Assessment" }),
    });
    expect(unauthorizedAuthor.status).toBe(403);

    // 3. Owning instructor creates assessment THROUGH M1 Gateway proxy (/api/v1/assessments/*)
    const createAssessment = await apiJson<{ id: string }>(
      `${M1_URL}/api/v1/assessments/instructor/assessments`,
      {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          courseId,
          title: "Live Full-Stack Exam (MCQ + Python + C++)",
          maxAttempts: 5,
        }),
      }
    );
    expect(createAssessment.status).toBe(201);
    const assessmentId = createAssessment.body.id;

    // Add MCQ item (multiple-choice, 10 pts)
    const mcqItem = await apiJson<{ id: string }>(
      `${M3_URL}/instructor/assessments/${assessmentId}/items`,
      {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          type: "mcq",
          title: "Async Grading Concepts",
          prompt: "Which verdicts indicate runtime/timeout issues?",
          points: 10,
          sortOrder: 1,
          mcqPayload: {
            mcqType: "multiple",
            options: [
              { id: "opt_ac", text: "AC" },
              { id: "opt_tle", text: "TLE" },
              { id: "opt_rte", text: "RTE" },
            ],
            correctOptionIds: ["opt_tle", "opt_rte"],
          },
        }),
      }
    );
    expect(mcqItem.status).toBe(201);

    // Add Python programming item (20 pts)
    const pyItem = await apiJson<{ id: string }>(
      `${M3_URL}/instructor/assessments/${assessmentId}/items`,
      {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          type: "programming",
          title: "Python Sum",
          prompt: "Read two integers and print their sum",
          points: 20,
          sortOrder: 2,
          programmingPayload: {
            language: "python",
            solution: "a, b = map(int, input().split()); print(a + b)",
            limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
            hiddenTestCases: [
              { id: "py_pub", input: "2 3\n", expectedOutput: "5\n", hidden: false, weight: 1 },
              { id: "py_hid", input: "15 27\n", expectedOutput: "42\n", hidden: true, weight: 1 },
            ],
          },
        }),
      }
    );
    expect(pyItem.status).toBe(201);

    // Add C++ programming item (20 pts)
    const cppItem = await apiJson<{ id: string }>(
      `${M3_URL}/instructor/assessments/${assessmentId}/items`,
      {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          type: "programming",
          title: "C++ Product",
          prompt: "Read two integers and print their product",
          points: 20,
          sortOrder: 3,
          programmingPayload: {
            language: "cpp",
            solution: "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a*b<<\"\\n\";}",
            limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
            hiddenTestCases: [
              { id: "cpp_pub", input: "4 5\n", expectedOutput: "20\n", hidden: false, weight: 1 },
              { id: "cpp_hid", input: "12 11\n", expectedOutput: "132\n", hidden: true, weight: 1 },
            ],
          },
        }),
      }
    );
    expect(cppItem.status).toBe(201);

    // Publish assessment
    const pubAssessment = await apiJson(
      `${M3_URL}/instructor/assessments/${assessmentId}/publish`,
      { method: "POST", token: owner.accessToken, body: "{}" }
    );
    expect(pubAssessment.status).toBe(200);

    // 4. Unenrolled learner is strictly blocked by M2 enrollment check (403 NOT_ENROLLED)
    const blocked = await apiJson(
      `${M3_URL}/learner/assessments/${assessmentId}/attempts`,
      { method: "POST", token: unenrolledLearner.accessToken, body: "{}" }
    );
    expect(blocked.status).toBe(403);

    // 5. Enrolled learner enrolls on M2, starts attempt on M3, verifies sanitization
    const enroll = await apiJson(`${M1_URL}/api/v1/courses/${courseId}/enroll`, {
      method: "POST",
      token: enrolledLearner.accessToken,
      body: "{}",
    });
    expect(enroll.status).toBe(201);

    const started = await apiJson<{
      attempt: { id: string; maxScore: number };
      items: Array<Record<string, any>>;
    }>(`${M3_URL}/learner/assessments/${assessmentId}/attempts`, {
      method: "POST",
      token: enrolledLearner.accessToken,
      body: "{}",
    });
    expect(started.status).toBe(201);
    expect(started.body.attempt.maxScore).toBe(50);
    // Anti-cheating verification
    expect(started.body.items[0]?.mcqPayload?.correctOptionIds).toBeUndefined();
    expect(started.body.items[1]?.programmingPayload?.solution).toBeUndefined();
    expect(started.body.items[1]?.programmingPayload?.hiddenTestCases).toBeUndefined();
    expect(started.body.items[1]?.programmingPayload?.sampleTestCases).toHaveLength(1);

    const attemptId = started.body.attempt.id;

    // 6. Submit MCQ answer (synchronous 10/10)
    const mcqAns = await apiJson<{ score: number; status: string }>(
      `${M3_URL}/learner/attempts/${attemptId}/answers`,
      {
        method: "POST",
        token: enrolledLearner.accessToken,
        body: JSON.stringify({
          itemId: mcqItem.body.id,
          selectedOptionIds: ["opt_rte", "opt_tle"],
        }),
      }
    );
    expect(mcqAns.status).toBe(200);
    expect(mcqAns.body).toMatchObject({ score: 10, status: "correct" });

    // 7. Submit Python AC + C++ AC code to real M6 judge
    const pySub = await apiJson<{ id: string; judgeJobId: string }>(
      `${M3_URL}/learner/attempts/${attemptId}/code-submissions`,
      {
        method: "POST",
        token: enrolledLearner.accessToken,
        body: JSON.stringify({
          itemId: pyItem.body.id,
          language: "python",
          sourceCode: "a, b = map(int, input().split())\nprint(a + b)\n",
        }),
      }
    );
    expect(pySub.status).toBe(202);
    expect(pySub.body.judgeJobId).toBeTruthy();

    const cppSub = await apiJson<{ id: string; judgeJobId: string }>(
      `${M3_URL}/learner/attempts/${attemptId}/code-submissions`,
      {
        method: "POST",
        token: enrolledLearner.accessToken,
        body: JSON.stringify({
          itemId: cppItem.body.id,
          language: "cpp",
          sourceCode:
            "#include <iostream>\nint main() { long long a, b; if (std::cin >> a >> b) std::cout << (a * b) << '\\n'; return 0; }\n",
        }),
      }
    );
    expect(cppSub.status).toBe(202);
    expect(cppSub.body.judgeJobId).toBeTruthy();

    // 8. Finish attempt and await live M6 sandbox callbacks
    const finished = await apiJson(`${M3_URL}/learner/attempts/${attemptId}/finish`, {
      method: "POST",
      token: enrolledLearner.accessToken,
      body: "{}",
    });
    expect(finished.status).toBe(200);

    const completed = await pollAttemptCompleted(attemptId, enrolledLearner.accessToken, 40_000);
    expect(completed.status).toBe("completed");
    expect(completed.score).toBe(50);
    expect(completed.maxScore).toBe(50);

    const pyResult = completed.codeSubmissions.find((s) => s.id === pySub.body.id);
    const cppResult = completed.codeSubmissions.find((s) => s.id === cppSub.body.id);
    expect(pyResult).toMatchObject({ status: "judged", finalStatus: "AC", score: 20 });
    expect(cppResult).toMatchObject({ status: "judged", finalStatus: "AC", score: 20 });
  }, 60_000);

  it("grades Python (WA, TLE, RTE) and C++ (CE, RTE) verdicts through live M6 sandboxes", async () => {
    const owner = await provisionInstructor("m3-verdicts-inst");
    const learner = await registerLearner("m3-verdicts-learner");

    // Create & publish course and enroll learner on M2
    const courseRes = await apiJson<{ data: { id: string } }>(`${M1_URL}/api/v1/courses`, {
      method: "POST",
      token: owner.accessToken,
      body: JSON.stringify({
        title: `M3 Verdicts Course ${crypto.randomUUID().slice(0, 6)}`,
        description: "Verifies WA, TLE, CE, RTE across Python and C++",
      }),
    });
    expect(courseRes.status).toBe(201);
    const courseId = courseRes.body.data.id;

    expect(
      (
        await apiJson(`${M1_URL}/api/v1/courses/${courseId}`, {
          method: "PATCH",
          token: owner.accessToken,
          body: JSON.stringify({ status: "published" }),
        })
      ).status
    ).toBe(200);

    expect(
      (
        await apiJson(`${M1_URL}/api/v1/courses/${courseId}/enroll`, {
          method: "POST",
          token: learner.accessToken,
          body: "{}",
        })
      ).status
    ).toBe(201);

    // Author assessment with Python + C++ items (tight 1000ms timeout so TLE completes quickly)
    const asmRes = await apiJson<{ id: string }>(`${M3_URL}/instructor/assessments`, {
      method: "POST",
      token: owner.accessToken,
      body: JSON.stringify({ courseId, title: "M6 Verdict Matrix", maxAttempts: 10 }),
    });
    expect(asmRes.status).toBe(201);
    const assessmentId = asmRes.body.id;

    const pyItem = (
      await apiJson<{ id: string }>(`${M3_URL}/instructor/assessments/${assessmentId}/items`, {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          type: "programming",
          title: "Python Verdict Target",
          prompt: "Print sum of two ints",
          points: 20,
          sortOrder: 1,
          programmingPayload: {
            language: "python",
            limits: { cpu: 1, memoryMb: 128, timeoutMs: 1000 },
            hiddenTestCases: [
              { id: "p1", input: "2 3\n", expectedOutput: "5\n", hidden: false, weight: 1 },
              { id: "p2", input: "10 20\n", expectedOutput: "30\n", hidden: true, weight: 1 },
            ],
          },
        }),
      })
    ).body;

    const cppItem = (
      await apiJson<{ id: string }>(`${M3_URL}/instructor/assessments/${assessmentId}/items`, {
        method: "POST",
        token: owner.accessToken,
        body: JSON.stringify({
          type: "programming",
          title: "C++ Verdict Target",
          prompt: "Print sum of two ints",
          points: 20,
          sortOrder: 2,
          programmingPayload: {
            language: "cpp",
            limits: { cpu: 1, memoryMb: 128, timeoutMs: 1500 },
            hiddenTestCases: [
              { id: "c1", input: "2 3\n", expectedOutput: "5\n", hidden: false, weight: 1 },
              { id: "c2", input: "10 20\n", expectedOutput: "30\n", hidden: true, weight: 1 },
            ],
          },
        }),
      })
    ).body;

    expect(
      (
        await apiJson(`${M3_URL}/instructor/assessments/${assessmentId}/publish`, {
          method: "POST",
          token: owner.accessToken,
          body: "{}",
        })
      ).status
    ).toBe(200);

    const cases: Array<{
      name: string;
      itemId: string;
      language: "python" | "cpp";
      sourceCode: string;
      expectedVerdict: string;
      expectedScore: number;
    }> = [
      {
        name: "Python WA (partial credit 1/2 tests)",
        itemId: pyItem.id,
        language: "python",
        sourceCode: "print(5)\n",
        expectedVerdict: "WA",
        expectedScore: 10,
      },
      {
        name: "Python TLE (infinite loop)",
        itemId: pyItem.id,
        language: "python",
        sourceCode: "while True:\n    pass\n",
        expectedVerdict: "TLE",
        expectedScore: 0,
      },
      {
        name: "Python RTE (ZeroDivisionError)",
        itemId: pyItem.id,
        language: "python",
        sourceCode: "print(1 // 0)\n",
        expectedVerdict: "RTE",
        expectedScore: 0,
      },
      {
        name: "C++ CE (compile error)",
        itemId: cppItem.id,
        language: "cpp",
        sourceCode: "int main() { this_is_not_valid_cpp }\n",
        expectedVerdict: "CE",
        expectedScore: 0,
      },
      {
        name: "C++ RTE (abort)",
        itemId: cppItem.id,
        language: "cpp",
        sourceCode: "#include <cstdlib>\nint main() { std::abort(); }\n",
        expectedVerdict: "RTE",
        expectedScore: 0,
      },
    ];

    for (const testCase of cases) {
      const started = await apiJson<{ attempt: { id: string } }>(
        `${M3_URL}/learner/assessments/${assessmentId}/attempts`,
        { method: "POST", token: learner.accessToken, body: "{}" }
      );
      expect(started.status).toBe(201);
      const attemptId = started.body.attempt.id;

      const sub = await apiJson<{ id: string }>(
        `${M3_URL}/learner/attempts/${attemptId}/code-submissions`,
        {
          method: "POST",
          token: learner.accessToken,
          body: JSON.stringify({
            itemId: testCase.itemId,
            language: testCase.language,
            sourceCode: testCase.sourceCode,
          }),
        }
      );
      expect(sub.status).toBe(202);

      expect(
        (
          await apiJson(`${M3_URL}/learner/attempts/${attemptId}/finish`, {
            method: "POST",
            token: learner.accessToken,
            body: "{}",
          })
        ).status
      ).toBe(200);

      const completed = await pollAttemptCompleted(attemptId, learner.accessToken, 45_000);
      const judged = completed.codeSubmissions.find((s) => s.id === sub.body.id);
      expect(completed.status).toBe("completed");
      expect(judged?.status).toBe("judged");
      expect(judged?.finalStatus).toBe(testCase.expectedVerdict);
      expect(judged?.score).toBe(testCase.expectedScore);
    }
  }, 180_000);
});

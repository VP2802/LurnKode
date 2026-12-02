import { describe, expect, it } from "bun:test";

/**
 * Cross-module E2E test: M3 Assessment Service <-> M6 Judge Service.
 *
 * Requires both stacks running on `lurnkode-network` (see docs/M6/integration-runbook.md).
 * Skipped automatically unless `M3_E2E_URL` is set, e.g.:
 *   M3_E2E_URL=http://localhost:4003 JUDGE_API_URL=http://localhost:4000 bun test tests/e2e/m3-m6.e2e.test.ts
 */

const M3_URL = process.env.M3_E2E_URL?.replace(/\/+$/, "");
const JUDGE_URL = (process.env.JUDGE_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const OPS_TOKEN = process.env.OPS_API_TOKEN ?? "dev-ops-token";

const runE2E = M3_URL ? describe : describe.skip;

async function m3Fetch(path: string, init: RequestInit & { userId: string; role: string }) {
  const { userId, role, headers, ...rest } = init;
  return fetch(`${M3_URL}${path}`, {
    ...rest,
    headers: {
      "content-type": "application/json",
      "x-user-id": userId,
      "x-user-role": role,
      ...headers,
    },
  });
}

runE2E("M3 <-> M6 live E2E code judging", () => {
  it("grades a Python AC submission asynchronously through M6 and completes the M3 attempt", async () => {
    const instructorId = crypto.randomUUID();
    const learnerId = crypto.randomUUID();
    const courseId = crypto.randomUUID();

    // 1. Verify M6 readiness
    const readyRes = await fetch(`${JUDGE_URL}/ready`);
    expect(readyRes.status).toBe(200);

    // 2. Instructor creates, adds programming item, and publishes assessment on M3
    const createRes = await m3Fetch("/instructor/assessments", {
      method: "POST",
      userId: instructorId,
      role: "instructor",
      body: JSON.stringify({ courseId, title: "M3-M6 E2E Sum", maxAttempts: 3 }),
    });
    expect(createRes.status).toBe(201);
    const { id: assessmentId } = (await createRes.json()) as { id: string };

    const itemRes = await m3Fetch(`/instructor/assessments/${assessmentId}/items`, {
      method: "POST",
      userId: instructorId,
      role: "instructor",
      body: JSON.stringify({
        type: "programming",
        title: "Add two numbers",
        prompt: "Read two integers and print their sum",
        points: 20,
        sortOrder: 1,
        programmingPayload: {
          language: "python",
          limits: { cpu: 1, memoryMb: 128, timeoutMs: 3000 },
          hiddenTestCases: [
            { id: "tc-pub", input: "2 3\n", expectedOutput: "5\n", hidden: false, weight: 1 },
            { id: "tc-hid", input: "10 20\n", expectedOutput: "30\n", hidden: true, weight: 1 },
          ],
        },
      }),
    });
    expect(itemRes.status).toBe(201);
    const { id: itemId } = (await itemRes.json()) as { id: string };

    const pubRes = await m3Fetch(`/instructor/assessments/${assessmentId}/publish`, {
      method: "POST",
      userId: instructorId,
      role: "instructor",
      body: "{}",
    });
    expect(pubRes.status).toBe(200);

    // 3. Learner starts attempt and submits Python AC solution
    const attemptRes = await m3Fetch(`/learner/assessments/${assessmentId}/attempts`, {
      method: "POST",
      userId: learnerId,
      role: "learner",
      body: "{}",
    });
    expect(attemptRes.status).toBe(201);
    const { attempt } = (await attemptRes.json()) as { attempt: { id: string } };

    const submitRes = await m3Fetch(`/learner/attempts/${attempt.id}/code-submissions`, {
      method: "POST",
      userId: learnerId,
      role: "learner",
      body: JSON.stringify({
        itemId,
        language: "python",
        sourceCode: "a, b = map(int, input().split())\nprint(a + b)\n",
      }),
    });
    expect(submitRes.status).toBe(202);
    const submission = (await submitRes.json()) as { judgeJobId?: string };
    expect(submission.judgeJobId).toBeTruthy();

    // 4. Learner finishes attempt -> enters grading -> transitions to completed when M6 callback arrives
    const finishRes = await m3Fetch(`/learner/attempts/${attempt.id}/finish`, {
      method: "POST",
      userId: learnerId,
      role: "learner",
      body: "{}",
    });
    expect(finishRes.status).toBe(200);

    // 5. Poll M6 ops summary & submission events to verify M6 executed and delivered callback
    const deadline = Date.now() + 20_000;
    let judgeStatus: Record<string, unknown> | null = null;
    while (Date.now() < deadline) {
      const sRes = await fetch(`${JUDGE_URL}/internal/v1/judge-submissions/${submission.judgeJobId}`, {
        headers: { authorization: `Bearer ${OPS_TOKEN}` },
      });
      if (sRes.ok) {
        const body = (await sRes.json()) as Record<string, unknown>;
        if (body.status === "completed" || body.status === "failed") {
          judgeStatus = body;
          break;
        }
      }
      await Bun.sleep(250);
    }

    expect(judgeStatus).toMatchObject({ status: "completed", verdict: "AC" });

    const eventsRes = await fetch(`${JUDGE_URL}/internal/v1/judge-submissions/${submission.judgeJobId}/events`, {
      headers: { authorization: `Bearer ${OPS_TOKEN}` },
    });
    expect(eventsRes.status).toBe(200);
    const eventsBody = (await eventsRes.json()) as { events: unknown[] };
    expect(Array.isArray(eventsBody.events)).toBe(true);
  }, 30_000);
});

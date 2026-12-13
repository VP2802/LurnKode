import { describe, expect, it } from "bun:test";
import { InMemoryAssessmentRepository } from "../../repositories/in-memory.assessment.repository";
import { JudgeServiceClient, type JudgeSubmissionRequest } from "../../clients/judge.client";
import { PrecheckService } from "../../services/precheck.service";
import { CallbackService } from "../../services/callback.service";
import { AttemptService } from "../../services/attempt.service";

describe("PrecheckService (Run Sample Tests)", () => {
  it("dispatches ONLY public sample test cases to M6, handles CE & AC callbacks, and isolates learners", async () => {
    const repo = new InMemoryAssessmentRepository();
    const dispatchedRequests: JudgeSubmissionRequest[] = [];

    const fakeJudge = new JudgeServiceClient(
      "http://judge.local",
      "test-token",
      3000,
      (async (_url, init) => {
        dispatchedRequests.push(JSON.parse(String(init?.body)) as JudgeSubmissionRequest);
        return new Response(
          JSON.stringify({
            judgeSubmissionId: "11111111-1111-4111-8111-111111111111",
            status: "queued",
          }),
          { status: 202, headers: { "content-type": "application/json" } }
        );
      }) as typeof fetch
    );

    const assessment = await repo.createAssessment({
      courseId: "course-1",
      title: "Precheck Quiz",
      status: "published",
      maxAttempts: 3,
      timeLimitSec: 1800,
    });
    const item = await repo.createItem({
      assessmentId: assessment.id,
      type: "programming",
      title: "ModPow",
      prompt: "Compute a^b mod m",
      points: 10,
      sortOrder: 1,
      programmingPayload: {
        language: "cpp",
        starterCode: "#include <iostream>\n",
        limits: { cpu: 1, memoryMb: 128, timeoutMs: 2000 },
        hiddenTestCases: [
          { id: "pub-1", input: "2 10 1000\n", expectedOutput: "24", hidden: false, weight: 1 },
          { id: "hid-1", input: "999999 999999 1000000007\n", expectedOutput: "42", hidden: true, weight: 1 },
        ],
      },
    });
    const attempt = await repo.createAttempt({
      assessmentId: assessment.id,
      userId: "learner-A",
      status: "in_progress",
      score: 0,
      maxScore: 10,
    });

    const prechecks = new PrecheckService(repo, fakeJudge);
    const attempts = new AttemptService(repo);
    const callbacks = new CallbackService(repo, attempts, prechecks);

    // 1. Start precheck -> MUST only send public test cases
    const started = await prechecks.startPrecheck(
      attempt.id,
      "learner-A",
      item.id,
      "cpp",
      "#include <iostream>\nint main(){return 0;}"
    );
    expect(started.status).toBe("queued");
    expect(started.totalTests).toBe(1);
    expect(dispatchedRequests).toHaveLength(1);
    expect(dispatchedRequests[0]!.judgePackage.testCases).toHaveLength(1);
    expect(dispatchedRequests[0]!.judgePackage.testCases[0]!.testCaseId).toBe("pub-1");
    expect(dispatchedRequests[0]!.judgePackage.testCases[0]!.visibility).toBe("public");

    // 2. Another learner cannot read learner-A's precheck (403)
    expect(() => prechecks.getPrecheck(attempt.id, "learner-B", started.precheckId)).toThrow(/Unauthorized/i);

    // 3. CallbackService routes precheck callback without creating DB code_submissions
    const cbRes = await callbacks.processJudgeCallback({
      submissionId: started.precheckId,
      status: "completed",
      compileMessage: null,
      executionMs: 14,
      memoryKb: 1024,
      testResults: [
        { testCaseId: "pub-1", status: "AC", executionMs: 14, hidden: false, actualOutput: "24" },
      ],
    });
    expect(cbRes.idempotent).toBe(false);
    expect(await repo.listCodeSubmissionsByAttemptId(attempt.id)).toHaveLength(0);

    const done = prechecks.getPrecheck(attempt.id, "learner-A", started.precheckId);
    expect(done.status).toBe("completed");
    expect(done.verdict).toBe("AC");
    expect(done.passedTests).toBe(1);
    expect(done.testResults[0]!.actualOutput).toBe("24");
  });
});

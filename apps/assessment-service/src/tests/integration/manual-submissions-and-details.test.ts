import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { assessmentRepository } from "../../repositories/assessment.repository";

const LEARNER_HEADERS = {
  "content-type": "application/json",
  "x-user-id": "learner-manual-1",
  "x-user-role": "learner",
};

const OTHER_LEARNER_HEADERS = {
  "content-type": "application/json",
  "x-user-id": "learner-manual-2",
  "x-user-role": "learner",
};

const INSTRUCTOR_HEADERS = {
  "content-type": "application/json",
  "x-user-id": "instructor-manual-1",
  "x-user-role": "instructor",
};

describe("Manual Assignment Submissions & Per-Testcase Judge Results", () => {
  it("preserves multi-attempt history, enforces 1MB cap, isolates learners, and allows instructor grading", async () => {
    const courseId = `course-manual-${Date.now()}`;
    const lessonId = `lesson-manual-${Date.now()}`;

    // Attempt 1: text only
    const res1 = await app.handle(
      new Request(`http://localhost/manual-submissions/lessons/${lessonId}`, {
        method: "POST",
        headers: LEARNER_HEADERS,
        body: JSON.stringify({ courseId, textAnswer: "First draft explanation" }),
      })
    );
    expect(res1.status).toBe(201);
    const body1 = (await res1.json()) as { data: { id: string; attemptNumber: number; status: string; hasFile: boolean } };
    expect(body1.data.attemptNumber).toBe(1);
    expect(body1.data.status).toBe("pending");
    expect(body1.data.hasFile).toBe(false);

    // Attempt 2: text + file attachment
    const sampleDataUrl = `data:text/plain;base64,${Buffer.from("print('hello')").toString("base64")}`;
    const res2 = await app.handle(
      new Request(`http://localhost/manual-submissions/lessons/${lessonId}`, {
        method: "POST",
        headers: LEARNER_HEADERS,
        body: JSON.stringify({
          courseId,
          textAnswer: "Second attempt with code file",
          fileName: "solution.py",
          fileContent: sampleDataUrl,
        }),
      })
    );
    expect(res2.status).toBe(201);
    const body2 = (await res2.json()) as { data: { id: string; attemptNumber: number; hasFile: boolean; fileName: string } };
    expect(body2.data.attemptNumber).toBe(2);
    expect(body2.data.hasFile).toBe(true);
    expect(body2.data.fileName).toBe("solution.py");

    // Oversized file (> 1MB) is rejected with 413
    const hugeBase64 = Buffer.alloc(1024 * 1024 + 64, 65).toString("base64");
    const resHuge = await app.handle(
      new Request(`http://localhost/manual-submissions/lessons/${lessonId}`, {
        method: "POST",
        headers: LEARNER_HEADERS,
        body: JSON.stringify({
          courseId,
          fileName: "huge.bin",
          fileContent: `data:application/octet-stream;base64,${hugeBase64}`,
        }),
      })
    );
    expect(resHuge.status).toBe(413);

    // Learner sees both attempts (newest first)
    const myRes = await app.handle(
      new Request(`http://localhost/manual-submissions/lessons/${lessonId}/me`, {
        headers: LEARNER_HEADERS,
      })
    );
    expect(myRes.status).toBe(200);
    const myBody = (await myRes.json()) as { data: Array<{ attemptNumber: number }> };
    expect(myBody.data.map((s) => s.attemptNumber)).toEqual([2, 1]);

    // Another learner cannot download/read the submission (404)
    const idorRes = await app.handle(
      new Request(`http://localhost/manual-submissions/${body2.data.id}`, {
        headers: OTHER_LEARNER_HEADERS,
      })
    );
    expect(idorRes.status).toBe(404);

    // Instructor lists course submissions and grades attempt 2
    const listCourseRes = await app.handle(
      new Request(`http://localhost/manual-submissions/courses/${courseId}`, {
        headers: INSTRUCTOR_HEADERS,
      })
    );
    expect(listCourseRes.status).toBe(200);
    const courseList = (await listCourseRes.json()) as { data: Array<{ id: string }> };
    expect(courseList.data.length).toBe(2);

    const gradeRes = await app.handle(
      new Request(`http://localhost/manual-submissions/${body2.data.id}/grade`, {
        method: "PATCH",
        headers: INSTRUCTOR_HEADERS,
        body: JSON.stringify({ score: 92, maxScore: 100, feedback: "Clean structure and edge-case handling!" }),
      })
    );
    expect(gradeRes.status).toBe(200);
    const graded = (await gradeRes.json()) as {
      data: { status: string; score: number; maxScore: number; feedback: string };
    };
    expect(graded.data.status).toBe("graded");
    expect(graded.data.score).toBe(92);
    expect(graded.data.feedback).toContain("Clean structure");
  });

  it("returns public test I/O in getAttempt while strictly omitting hidden test I/O", async () => {
    const assessment = await assessmentRepository.createAssessment({
      courseId: `course-io-${Date.now()}`,
      title: "IO Visibility Check",
      status: "published",
      maxAttempts: 3,
      timeLimitSec: 600,
    });
    const item = await assessmentRepository.createItem({
      assessmentId: assessment.id,
      type: "programming",
      title: "Sum",
      prompt: "Print a + b",
      points: 10,
      sortOrder: 1,
      programmingPayload: {
        language: "python",
        starterCode: "",
        hiddenTestCases: [
          { id: "pub_1", input: "1 2\n", expectedOutput: "3\n", hidden: false, weight: 1 },
          { id: "hid_1", input: "99 1\n", expectedOutput: "100\n", hidden: true, weight: 1 },
        ],
        limits: { cpu: 1, timeoutMs: 1000, memoryMb: 128 },
      },
    });
    const attempt = await assessmentRepository.createAttempt({
      assessmentId: assessment.id,
      userId: "learner-io-1",
      status: "completed",
      score: 5,
      maxScore: 10,
    });
    const sub = await assessmentRepository.createCodeSubmission({
      attemptId: attempt.id,
      itemId: item.id,
      language: "python",
      sourceCode: "print(3)",
      status: "judged",
      finalStatus: "WA",
      score: 5,
      maxScore: 10,
      executionMs: 22,
    });
    await assessmentRepository.insertTestResults(sub.id, [
      {
        testCaseId: "pub_1",
        status: "AC",
        executionMs: 10,
        hidden: false,
        input: "1 2\n",
        expectedOutput: "3\n",
        actualOutput: "3\n",
      },
      {
        testCaseId: "hid_1",
        status: "WA",
        executionMs: 12,
        hidden: true,
        input: "99 1\n", // even if somehow stored, getAttempt MUST strip it
        expectedOutput: "100\n",
        actualOutput: "3\n",
      },
    ]);

    const res = await app.handle(
      new Request(`http://localhost/learner/attempts/${attempt.id}`, {
        headers: { "x-user-id": "learner-io-1", "x-user-role": "learner" },
      })
    );
    expect(res.status).toBe(200);
    const payload = (await res.json()) as {
      codeSubmissions: Array<{
        testResults: Array<{
          testCaseId: string;
          visibility: string;
          status: string;
          input?: string | null;
          expectedOutput?: string | null;
          actualOutput?: string | null;
        }>;
      }>;
    };
    const [pub, hid] = payload.codeSubmissions[0]!.testResults;
    expect(pub).toMatchObject({
      testCaseId: "pub_1",
      visibility: "public",
      status: "AC",
      input: "1 2\n",
      expectedOutput: "3\n",
      actualOutput: "3\n",
    });
    expect(hid).toEqual({
      testCaseId: "hid_1",
      visibility: "hidden",
      status: "WA",
      executionMs: 12,
    });
    expect("input" in hid!).toBe(false);
    expect("expectedOutput" in hid!).toBe(false);
    expect("actualOutput" in hid!).toBe(false);
  });
});

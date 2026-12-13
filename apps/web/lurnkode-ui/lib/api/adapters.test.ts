import { describe, expect, it } from "bun:test";
import {
  adaptBackendCodingAssignment,
  adaptBackendCourse,
  adaptBackendCourseDetail,
  adaptBackendJudgeJob,
  adaptBackendLessonQuiz,
  adaptBackendRagCitation,
  adaptBackendRagMessage,
  adaptCoursePrerequisites,
  adaptSendRagMessageResponse,
} from "./adapters";
import type {
  BackendCodingAssignment,
  BackendCourse,
  BackendCourseDetail,
  BackendEnrollment,
  BackendJudgeJob,
  BackendLessonQuiz,
  BackendRagMessage,
} from "./types";

describe("api/adapters", () => {
  it("adapts M2 BackendCourse with category fallback and enrollment status", () => {
    const courseDto: BackendCourse = {
      id: "c-1",
      instructorId: "inst-1",
      title: "Data Structures & Algorithms",
      description: "Core CS",
      status: "published",
      createdAt: "2026-01-01T00:00:00Z",
      instructorName: "Dr. Nguyen",
      categoryId: null,
      categoryName: null,
    };

    const notEnrolled = adaptBackendCourse(courseDto, null);
    expect(notEnrolled.status).toBe("not_enrolled");
    expect(notEnrolled.category).toBe("Uncategorized");
    expect(notEnrolled.instructor).toBe("Dr. Nguyen");

    const completedEnrollment: BackendEnrollment = {
      id: "e-1",
      courseId: "c-1",
      learnerId: "u-1",
      status: "completed",
      progress: 100,
      enrolledAt: "2026-01-02T00:00:00Z",
    };

    const completed = adaptBackendCourse(
      { ...courseDto, categoryId: "cat-1", categoryName: "Algorithms" },
      completedEnrollment
    );
    expect(completed.status).toBe("completed");
    expect(completed.category).toBe("Algorithms");
    expect(completed.categoryId).toBe("cat-1");
  });

  it("adapts M2 BackendCourseDetail sequential lesson status and prerequisites", () => {
    const detailDto: BackendCourseDetail = {
      id: "c-2",
      instructorId: "inst-1",
      title: "Advanced Graphs",
      description: null,
      status: "published",
      createdAt: "2026-01-01T00:00:00Z",
      chapters: [
        {
          id: "ch-1",
          courseId: "c-2",
          title: "Foundations",
          orderIndex: 1,
          createdAt: "2026-01-01T00:00:00Z",
          lessons: [
            { id: "l-1", chapterId: "ch-1", title: "BFS", orderIndex: 1, createdAt: "2026-01-01T00:00:00Z" },
            { id: "l-2", chapterId: "ch-1", title: "DFS", orderIndex: 2, createdAt: "2026-01-01T00:00:00Z" },
            { id: "l-3", chapterId: "ch-1", title: "Dijkstra", orderIndex: 3, createdAt: "2026-01-01T00:00:00Z" },
          ],
        },
      ],
      prerequisites: [
        { id: "p-1", prerequisiteCourseId: "c-1", title: "Intro to CS" },
      ],
    };

    const enrollment: BackendEnrollment = {
      id: "e-2",
      courseId: "c-2",
      learnerId: "u-1",
      status: "active",
      progress: 33,
      lastAccessedLessonId: "l-1",
      enrolledAt: "2026-01-02T00:00:00Z",
    };

    const completedPrereq: BackendEnrollment = {
      id: "e-1",
      courseId: "c-1",
      learnerId: "u-1",
      status: "completed",
      progress: 100,
      enrolledAt: "2026-01-01T00:00:00Z",
    };

    const adapted = adaptBackendCourseDetail(detailDto, enrollment, [
      enrollment,
      completedPrereq,
    ]);

    expect(adapted.chapters[0].lessons.map((l) => l.status)).toEqual([
      "completed",
      "in_progress",
      "locked",
    ]);
    expect(adapted.prerequisites?.[0]).toEqual({
      id: "c-1",
      title: "Intro to CS",
      description: undefined,
      isCompleted: true,
    });
  });

  it("adapts M3 LessonQuiz questions sorted by orderIndex", () => {
    const quizDto: BackendLessonQuiz = {
      lessonId: "l-1",
      passingScore: 70,
      totalPoints: 2,
      questions: [
        {
          id: "q-2",
          lessonId: "l-1",
          question: "Second?",
          options: ["A1", "B1"],
          orderIndex: 2,
          points: 1,
        },
        {
          id: "q-1",
          lessonId: "l-1",
          question: "First?",
          options: ["Yes", "No"],
          orderIndex: 1,
          points: 1,
        },
      ],
    };

    const adapted = adaptBackendLessonQuiz(quizDto);
    expect(adapted.questions.map((q) => q.id)).toEqual(["q-1", "q-2"]);
    expect(adapted.questions[0].options[0]).toEqual({
      id: "q-1-opt-0",
      label: "A",
      text: "Yes",
    });
  });

  it("adapts M6 CodingAssignment and JudgeJobResult", () => {
    const assignmentDto: BackendCodingAssignment = {
      id: "a-1",
      lessonId: "l-1",
      title: "Two Sum",
      description: "Find two numbers",
      supportedLanguages: ["python", "cpp"],
      starterCode: "def solve():\n    pass",
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      passingScore: 100,
      testCases: [
        {
          id: "tc-1",
          assignmentId: "a-1",
          input: "1 2",
          expectedOutput: "3",
          isHidden: false,
          points: 50,
          orderIndex: 1,
        },
      ],
    };

    const adaptedAssignment = adaptBackendCodingAssignment(assignmentDto);
    expect(adaptedAssignment.starterCodeByLanguage).toEqual({
      python: "def solve():\n    pass",
    });
    expect(adaptedAssignment.maxScore).toBe(50);

    const jobDto: BackendJudgeJob = {
      jobId: "j-1",
      assignmentId: "a-1",
      status: "completed",
      verdict: "accepted",
      score: 50,
      maxScore: 50,
      passed: true,
      testCaseResults: [
        { testCaseId: "tc-1", passed: true, status: "accepted", executionTimeMs: 12 },
      ],
      createdAt: "2026-01-01T00:00:00Z",
    };

    const adaptedJob = adaptBackendJudgeJob(jobDto);
    expect(adaptedJob.passedCount).toBe(1);
    expect(adaptedJob.totalCount).toBe(1);
    expect(adaptedJob.verdict).toBe("accepted");
  });

  it("adapts M4 RAG citations and infers out_of_scope when assistant has 0 citations", () => {
    const citation = adaptBackendRagCitation(
      {
        id: "",
        content: "Binary search runs in O(log n).",
        metadata: { materialId: "m-1", lessonId: "l-2", title: "Searching" },
      },
      0
    );
    expect(citation.id).toBe("m-1-0");
    expect(citation.lessonId).toBe("l-2");
    expect(citation.title).toBe("Searching");
    expect(citation.snippet).toBe("Binary search runs in O(log n).");

    const oosDto: BackendRagMessage = {
      id: "msg-2",
      conversationId: "conv-1",
      role: "assistant",
      content: "That topic is outside the course materials.",
      citations: [],
      createdAt: "2026-01-01T00:00:00Z",
    };

    const adaptedOos = adaptBackendRagMessage(oosDto);
    expect(adaptedOos.status).toBe("out_of_scope");

    const response = adaptSendRagMessageResponse({
      userMessage: {
        id: "msg-1",
        conversationId: "conv-1",
        role: "user",
        content: "Explain binary search",
        createdAt: "2026-01-01T00:00:00Z",
      },
      assistantMessage: {
        id: "msg-3",
        conversationId: "conv-1",
        role: "assistant",
        content: "Binary search divides the sorted array in half.",
        citations: [{ id: "cit-1", title: "Week 2 Notes", snippet: "Divide and conquer" }],
        createdAt: "2026-01-01T00:00:01Z",
      },
    });

    expect(response.userMessage?.role).toBe("user");
    expect(response.assistantMessage.status).toBe("answered");
    expect(response.assistantMessage.citations).toHaveLength(1);
  });

  it("parses courses.prerequisites safely from PostgreSQL TEXT, null, or structured array", () => {
    expect(adaptCoursePrerequisites(null)).toEqual([]);
    expect(adaptCoursePrerequisites("")).toEqual([]);
    expect(adaptCoursePrerequisites("   ")).toEqual([]);

    const fromText = adaptCoursePrerequisites(
      "Algorithms & Data Structures Mastery, Database Internals & PostgreSQL\nLinear Algebra"
    );
    expect(fromText).toEqual([
      { id: "prereq-0", title: "Algorithms & Data Structures Mastery", isCompleted: false },
      { id: "prereq-1", title: "Database Internals & PostgreSQL", isCompleted: false },
      { id: "prereq-2", title: "Linear Algebra", isCompleted: false },
    ]);

    const fromArray = adaptCoursePrerequisites(
      [{ id: "p-1", prerequisiteCourseId: "c-100", title: "Intro to Programming" }],
      new Set(["c-100"])
    );
    expect(fromArray).toEqual([
      {
        id: "c-100",
        title: "Intro to Programming",
        description: undefined,
        isCompleted: true,
      },
    ]);
  });
});

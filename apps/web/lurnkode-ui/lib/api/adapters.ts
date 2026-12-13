import {
  BackendAssessmentSubmission,
  BackendCodeSubmission,
  BackendCodingAssignment,
  BackendCodingTestCase,
  BackendCourse,
  BackendCourseDetail,
  BackendCoursePrerequisite,
  BackendEnrollment,
  BackendJudgeJob,
  BackendLessonQuiz,
  BackendQuizAnswerDetail,
  BackendQuizAttempt,
  BackendQuizQuestion,
  BackendRagCitation,
  BackendRagConversation,
  BackendRagMessage,
  BackendTestCaseExecutionResult,
  SendRagMessageResponse,
} from "./types";
import {
  Course,
  CourseDetail,
  CoursePrerequisite,
  Chapter,
  Lesson,
  CourseStatus,
} from "@/types/course";
import {
  AssessmentSubmissionSummary,
  CodeSubmission,
  CodingAssignment,
  CodingLanguage,
  CodingTestCase,
  JudgeJobResult,
  LessonQuiz,
  QuizAttempt,
  QuizOption,
  QuizQuestion,
  QuizQuestionResult,
  TestCaseExecutionResult,
} from "@/types/assessment";
import {
  RagCitation,
  RagConversation,
  RagMessage,
} from "@/types/rag";

export function adaptBackendCoursePrerequisite(
  prereq: BackendCoursePrerequisite,
  completedCourseIds?: Set<string>
): CoursePrerequisite {
  const targetCourseId = prereq.prerequisiteCourseId || prereq.id;
  const isCompleted =
    prereq.isCompleted ??
    (completedCourseIds ? completedCourseIds.has(targetCourseId) : undefined);

  return {
    id: targetCourseId,
    title: prereq.title,
    description: prereq.description ?? undefined,
    isCompleted,
  };
}

/**
 * Safely parses `courses.prerequisites` from either PostgreSQL TEXT (comma/newline-separated)
 * or an array of structured `BackendCoursePrerequisite` objects.
 */
export function adaptCoursePrerequisites(
  raw: string | BackendCoursePrerequisite[] | null | undefined,
  completedCourseIds?: Set<string>
): CoursePrerequisite[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((p) => adaptBackendCoursePrerequisite(p, completedCourseIds));
  }
  if (typeof raw === "string") {
    return raw
      .split(/[\n,;]+/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .map((title, idx) => ({
        id: `prereq-${idx}`,
        title,
        isCompleted: false,
      }));
  }
  return [];
}

/**
 * Transforms Backend M2 course item into M5 Course view model
 */
export function adaptBackendCourse(
  bCourse: BackendCourse,
  enrollment?: BackendEnrollment | null
): Course {
  const isEnrolled = !!enrollment;
  const progress = enrollment ? enrollment.progress ?? 0 : 0;
  const isCompleted =
    isEnrolled &&
    (progress >= 100 || enrollment.status === "completed");

  const status: CourseStatus = !isEnrolled
    ? "not_enrolled"
    : isCompleted
    ? "completed"
    : "in_progress";

  const instructor =
    bCourse.instructorName ||
    bCourse.instructor?.fullName ||
    "Instructor";

  return {
    id: bCourse.id,
    slug: bCourse.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    title: bCourse.title,
    description: bCourse.description || "",
    instructor,
    status,
    thumbnailUrl: bCourse.thumbnailUrl ?? undefined,
    progress,
    categoryId: bCourse.categoryId ?? null,
    category: bCourse.categoryName ?? "Uncategorized",
    prerequisites: adaptCoursePrerequisites(bCourse.prerequisites),
    createdAt: bCourse.createdAt,
  };
}

/**
 * Transforms Backend M2 course detail into M5 CourseDetail view model
 */
export function adaptBackendCourseDetail(
  detail: BackendCourseDetail,
  enrollment?: BackendEnrollment | null,
  allEnrollments?: BackendEnrollment[]
): CourseDetail {
  let totalLessons = 0;
  let unlockedRank = 0;

  // Collect lessons to compute sequence
  const allLessons: Array<{ id: string; chapterOrder: number; lessonOrder: number }> = [];
  detail.chapters.forEach((ch) => {
    ch.lessons.forEach((l) => {
      totalLessons += 1;
      allLessons.push({
        id: l.id,
        chapterOrder: ch.orderIndex,
        lessonOrder: l.orderIndex,
      });
    });
  });

  allLessons.sort((a, b) => {
    if (a.chapterOrder !== b.chapterOrder) return a.chapterOrder - b.chapterOrder;
    return a.lessonOrder - b.lessonOrder;
  });

  if (enrollment?.lastAccessedLessonId) {
    const idx = allLessons.findIndex((l) => l.id === enrollment.lastAccessedLessonId);
    if (idx !== -1) {
      unlockedRank = idx + 1;
    }
  }

  const overallProgress =
    totalLessons > 0 ? Math.round((unlockedRank / totalLessons) * 100) : 0;

  const status: CourseStatus = !enrollment
    ? "not_enrolled"
    : overallProgress >= 100
    ? "completed"
    : "in_progress";

  const chapters: Chapter[] = detail.chapters.map((ch) => {
    const lessons: Lesson[] = ch.lessons.map((l) => {
      const lessonRank =
        allLessons.findIndex((item) => item.id === l.id) + 1;

      // Sequential unlock logic:
      // First lesson is unlocked when enrolled; next unlocked after completing previous.
      let lessonStatus: "completed" | "in_progress" | "locked" = "locked";
      if (!enrollment) {
        lessonStatus = "locked";
      } else if (lessonRank <= unlockedRank) {
        lessonStatus = "completed";
      } else if (lessonRank === unlockedRank + 1) {
        lessonStatus = "in_progress";
      } else {
        lessonStatus = "locked";
      }

      return {
        id: l.id,
        orderIndex: `${ch.orderIndex}.${l.orderIndex}`,
        lessonNumber: l.orderIndex,
        title: l.title,
        materials: ["markdown"],
        status: lessonStatus,
        duration: "20 min",
      };
    });

    return {
      id: ch.id,
      chapterNumber: ch.orderIndex,
      title: ch.title,
      createdAt: new Date(ch.createdAt).toLocaleDateString("en-US"),
      isLocked: lessons.every((l) => l.status === "locked"),
      lessons,
    };
  });

  const instructor =
    detail.instructorName ||
    detail.instructor?.fullName ||
    "Instructor";

  const completedCourseIds = allEnrollments
    ? new Set(
        allEnrollments
          .filter((e) => e.status === "completed" || (e.progress ?? 0) >= 100)
          .map((e) => e.courseId)
      )
    : undefined;

  return {
    id: detail.id,
    slug: detail.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    title: detail.title,
    description: detail.description || "",
    instructor,
    status,
    overallProgress,
    categoryId: detail.categoryId ?? null,
    category: detail.categoryName ?? "Uncategorized",
    prerequisites: adaptCoursePrerequisites(
      detail.prerequisites,
      completedCourseIds
    ),
    createdAt: detail.createdAt,
    chapters,
  };
}

function adaptQuizOptionLabel(index: number): string {
  return String.fromCharCode(65 + index);
}

function adaptQuizAnswerDetail(
  answer: BackendQuizAnswerDetail
): QuizQuestionResult {
  return {
    questionId: answer.questionId,
    selectedOptionIndex: answer.selectedOptionIndex,
    correctOptionIndex: answer.correctOptionIndex,
    isCorrect: answer.isCorrect,
    pointsEarned: answer.pointsEarned,
    explanation: answer.explanation ?? undefined,
  };
}

function adaptTestCaseExecutionResult(
  result: BackendTestCaseExecutionResult
): TestCaseExecutionResult {
  return {
    testCaseId: result.testCaseId,
    passed: result.passed,
    status: result.status,
    input: result.input ?? undefined,
    expectedOutput: result.expectedOutput ?? undefined,
    actualOutput: result.actualOutput ?? undefined,
    stdout: result.stdout ?? undefined,
    stderr: result.stderr ?? undefined,
    executionTimeMs: result.executionTimeMs ?? undefined,
    memoryUsedKb: result.memoryUsedKb ?? undefined,
    isHidden: Boolean(result.isHidden),
  };
}

function adaptStarterCodeMap(
  starterCode: Record<string, string> | string | null | undefined,
  supportedLanguages: CodingLanguage[]
): Record<string, string> {
  if (!starterCode) return {};
  if (typeof starterCode === "string") {
    const primaryLanguage = supportedLanguages[0] ?? "javascript";
    return { [primaryLanguage]: starterCode };
  }
  return { ...starterCode };
}

/**
 * Transforms Backend M3 MCQ question DTO into QuizQuestion view model
 */
export function adaptBackendQuizQuestion(
  dto: BackendQuizQuestion
): QuizQuestion {
  const options: QuizOption[] = dto.options.map((opt, idx) => {
    if (typeof opt === "string") {
      return {
        id: `${dto.id}-opt-${idx}`,
        label: adaptQuizOptionLabel(idx),
        text: opt,
      };
    }
    return {
      id: opt.id ?? `${dto.id}-opt-${idx}`,
      label: opt.label ?? adaptQuizOptionLabel(idx),
      text: opt.text,
    };
  });

  return {
    id: dto.id,
    lessonId: dto.lessonId,
    question: dto.question,
    options,
    correctOptionIndex:
      dto.correctOptionIndex !== null && dto.correctOptionIndex !== undefined
        ? dto.correctOptionIndex
        : undefined,
    explanation: dto.explanation ?? undefined,
    points: dto.points ?? 1,
    orderIndex: dto.orderIndex,
  };
}

/**
 * Transforms Backend M3 quiz attempt DTO into QuizAttempt view model
 */
export function adaptBackendQuizAttempt(
  dto: BackendQuizAttempt
): QuizAttempt {
  return {
    id: dto.id,
    lessonId: dto.lessonId,
    learnerId: dto.learnerId,
    score: dto.score,
    maxScore: dto.maxScore,
    percentage: dto.percentage,
    passed: dto.passed,
    answers: (dto.answers ?? []).map(adaptQuizAnswerDetail),
    submittedAt: dto.submittedAt,
  };
}

/**
 * Transforms Backend M3 lesson quiz DTO into LessonQuiz view model
 */
export function adaptBackendLessonQuiz(dto: BackendLessonQuiz): LessonQuiz {
  const questions = [...(dto.questions ?? [])]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(adaptBackendQuizQuestion);

  return {
    lessonId: dto.lessonId,
    passingScore: dto.passingScore,
    totalPoints: dto.totalPoints,
    questions,
    latestAttempt: dto.latestAttempt
      ? adaptBackendQuizAttempt(dto.latestAttempt)
      : undefined,
  };
}

/**
 * Transforms Backend M6 test case DTO into CodingTestCase view model
 */
export function adaptBackendCodingTestCase(
  dto: BackendCodingTestCase
): CodingTestCase {
  return {
    id: dto.id,
    assignmentId: dto.assignmentId,
    input: dto.input,
    expectedOutput: dto.expectedOutput,
    isHidden: dto.isHidden,
    points: dto.points ?? 1,
    orderIndex: dto.orderIndex,
  };
}

/**
 * Transforms Backend M6 coding assignment DTO into CodingAssignment view model
 */
export function adaptBackendCodingAssignment(
  dto: BackendCodingAssignment
): CodingAssignment {
  const testCases = [...(dto.testCases ?? [])]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map(adaptBackendCodingTestCase);

  const computedMaxScore = testCases.reduce((sum, tc) => sum + tc.points, 0);

  return {
    id: dto.id,
    lessonId: dto.lessonId,
    title: dto.title,
    description: dto.description,
    supportedLanguages: dto.supportedLanguages ?? [],
    starterCodeByLanguage: adaptStarterCodeMap(
      dto.starterCode,
      dto.supportedLanguages ?? []
    ),
    timeLimitMs: dto.timeLimitMs,
    memoryLimitMb: dto.memoryLimitMb,
    passingScore: dto.passingScore,
    maxScore: dto.maxScore ?? computedMaxScore,
    testCases,
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt,
  };
}

/**
 * Transforms Backend M6 Redis/Docker Judge job DTO into JudgeJobResult view model
 */
export function adaptBackendJudgeJob(dto: BackendJudgeJob): JudgeJobResult {
  const testCaseResults = (dto.testCaseResults ?? []).map(
    adaptTestCaseExecutionResult
  );
  const passedCount =
    dto.passedCount ?? testCaseResults.filter((tc) => tc.passed).length;
  const totalCount = dto.totalCount ?? testCaseResults.length;

  return {
    jobId: dto.jobId,
    submissionId: dto.submissionId ?? undefined,
    assignmentId: dto.assignmentId,
    status: dto.status,
    verdict: dto.verdict ?? undefined,
    score: dto.score ?? 0,
    maxScore: dto.maxScore ?? 0,
    passedCount,
    totalCount,
    passed: Boolean(dto.passed),
    compileError: dto.compileError ?? undefined,
    stdout: dto.stdout ?? undefined,
    stderr: dto.stderr ?? undefined,
    executionTimeMs: dto.executionTimeMs ?? undefined,
    memoryUsedKb: dto.memoryUsedKb ?? undefined,
    testCaseResults,
    createdAt: dto.createdAt,
    completedAt: dto.completedAt ?? undefined,
  };
}

/**
 * Transforms Backend M6 code submission DTO into CodeSubmission view model
 */
export function adaptBackendCodeSubmission(
  dto: BackendCodeSubmission
): CodeSubmission {
  return {
    id: dto.id,
    jobId: dto.jobId,
    assignmentId: dto.assignmentId,
    lessonId: dto.lessonId,
    learnerId: dto.learnerId,
    language: dto.language,
    sourceCode: dto.sourceCode,
    status: dto.status,
    verdict: dto.verdict ?? undefined,
    score: dto.score,
    maxScore: dto.maxScore,
    passedCount: dto.passedCount,
    totalCount: dto.totalCount,
    passed: dto.passed,
    compileError: dto.compileError ?? undefined,
    stdout: dto.stdout ?? undefined,
    stderr: dto.stderr ?? undefined,
    executionTimeMs: dto.executionTimeMs ?? undefined,
    memoryUsedKb: dto.memoryUsedKb ?? undefined,
    testCaseResults: (dto.testCaseResults ?? []).map(
      adaptTestCaseExecutionResult
    ),
    feedback: dto.feedback ?? undefined,
    submittedAt: dto.submittedAt,
    gradedAt: dto.gradedAt ?? undefined,
  };
}

/**
 * Transforms Backend M3/M6 submission summary DTO into AssessmentSubmissionSummary view model
 */
export function adaptBackendAssessmentSubmission(
  dto: BackendAssessmentSubmission
): AssessmentSubmissionSummary {
  return {
    id: dto.id,
    type: dto.type,
    courseId: dto.courseId,
    lessonId: dto.lessonId,
    lessonTitle: dto.lessonTitle ?? "Untitled Lesson",
    learnerId: dto.learnerId,
    learnerName: dto.learnerName ?? "Learner",
    learnerEmail: dto.learnerEmail ?? undefined,
    status: dto.status,
    verdict: dto.verdict ?? undefined,
    score: dto.score,
    maxScore: dto.maxScore,
    passed: dto.passed,
    language: dto.language ?? undefined,
    sourceCode: dto.sourceCode ?? undefined,
    testCaseResults: (dto.testCaseResults ?? []).map(
      adaptTestCaseExecutionResult
    ),
    quizAnswers: (dto.quizAnswers ?? []).map(adaptQuizAnswerDetail),
    feedback: dto.feedback ?? undefined,
    submittedAt: dto.submittedAt,
    gradedAt: dto.gradedAt ?? undefined,
  };
}

// -------------------------------------------------------------
// M4: RAG AI Tutor Adapters
// -------------------------------------------------------------
export function adaptBackendRagCitation(
  dto: BackendRagCitation,
  index = 0
): RagCitation {
  const meta = dto.metadata ?? undefined;
  const materialId = dto.materialId ?? meta?.materialId ?? undefined;
  const lessonId = dto.lessonId ?? meta?.lessonId ?? undefined;
  const courseId = dto.courseId ?? meta?.courseId ?? undefined;
  const title =
    dto.title ??
    dto.materialTitle ??
    meta?.title ??
    `Course Material ${index + 1}`;
  const snippet = dto.snippet ?? dto.excerpt ?? dto.content ?? "";

  return {
    id: dto.id || `${materialId || lessonId || "citation"}-${index}`,
    materialId,
    lessonId,
    courseId,
    title,
    snippet,
    pageNumber: dto.pageNumber ?? meta?.pageNumber ?? undefined,
    section: dto.section ?? meta?.section ?? undefined,
    chunkIndex: dto.chunkIndex ?? meta?.chunkIndex ?? undefined,
    score: dto.score ?? undefined,
  };
}

export function adaptBackendRagMessage(dto: BackendRagMessage): RagMessage {
  const citations = (dto.citations ?? []).map((citation, idx) =>
    adaptBackendRagCitation(citation, idx)
  );
  const status =
    dto.status ??
    (dto.role === "assistant"
      ? citations.length === 0
        ? "out_of_scope"
        : "answered"
      : undefined);

  return {
    id: dto.id,
    conversationId: dto.conversationId,
    role: dto.role,
    content: dto.content,
    status: status ?? undefined,
    citations,
    feedback: dto.feedback ?? undefined,
    createdAt: dto.createdAt,
  };
}

export function adaptBackendRagConversation(
  dto: BackendRagConversation
): RagConversation {
  return {
    id: dto.id,
    courseId: dto.courseId,
    lessonId: dto.lessonId ?? undefined,
    title: dto.title ?? undefined,
    messages: (dto.messages ?? []).map(adaptBackendRagMessage),
    createdAt: dto.createdAt,
    updatedAt: dto.updatedAt ?? dto.createdAt,
  };
}

export function adaptSendRagMessageResponse(
  response: SendRagMessageResponse | BackendRagMessage
): { userMessage?: RagMessage; assistantMessage: RagMessage } {
  if ("role" in response && "content" in response) {
    return {
      assistantMessage: adaptBackendRagMessage(response),
    };
  }

  const assistantDto = response.assistantMessage ?? response.message;
  if (!assistantDto) {
    throw new Error("RAG response did not include an assistant message.");
  }

  return {
    userMessage: response.userMessage
      ? adaptBackendRagMessage(response.userMessage)
      : undefined,
    assistantMessage: adaptBackendRagMessage(assistantDto),
  };
}

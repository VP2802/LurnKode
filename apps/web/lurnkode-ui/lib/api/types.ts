/**
 * Type definitions for M1 (Auth & Identity) and M2 (Learning Management) APIs
 */

export interface ApiMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponse<T> {
  success?: boolean;
  data: T;
  meta?: ApiMeta;
  error?: ApiErrorPayload;
}

// -------------------------------------------------------------
// M1: Auth & User Types
// -------------------------------------------------------------
export type UserRole = "Admin" | "Instructor" | "Learner";
export type UserStatus = "active" | "locked";

export interface ApiUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthTokens {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface AuthResponseData {
  userId: string;
  role: UserRole;
  user: ApiUser;
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
}

// -------------------------------------------------------------
// M2: Learning Management Types
// -------------------------------------------------------------
export type CourseStatus = "draft" | "published";
export type MaterialType = "video" | "markdown" | "slide";

export interface BackendCategory {
  id: string;
  name: string;
  createdAt: string;
}

export interface BackendCoursePrerequisite {
  id: string;
  prerequisiteCourseId?: string;
  title: string;
  description?: string | null;
  isCompleted?: boolean;
}

export interface BackendCourse {
  id: string;
  instructorId: string;
  title: string;
  description: string | null;
  status: CourseStatus;
  categoryId?: string | null;
  categoryName?: string | null;
  prerequisites?: BackendCoursePrerequisite[];
  createdAt: string;
  instructorName?: string | null;
  instructor?: {
    id: string;
    fullName: string;
    email?: string;
    avatarUrl?: string | null;
  } | null;
}

export interface BackendMaterial {
  id: string;
  lessonId: string;
  type: MaterialType;
  title: string;
  contentUrl: string | null;
  textContent: string | null;
  metadata?: Record<string, unknown> | null;
  isRagSource: boolean;
  createdAt: string;
}

export interface BackendLesson {
  id: string;
  chapterId: string;
  title: string;
  orderIndex: number;
  createdAt: string;
  materials?: BackendMaterial[];
}

export interface BackendChapter {
  id: string;
  courseId: string;
  title: string;
  orderIndex: number;
  createdAt: string;
  lessons: BackendLesson[];
}

export interface BackendCourseDetail extends BackendCourse {
  chapters: BackendChapter[];
}

export interface BackendEnrollment {
  id: string;
  learnerId: string;
  courseId: string;
  lastAccessedLessonId: string | null;
  createdAt: string;
  course?: BackendCourse;
  lastAccessedLesson?: BackendLesson | null;
  progress?: number;
  totalLessons?: number;
  completedLessons?: number;
  status?: "in_progress" | "completed";
}

export interface BackendDiscussion {
  id: string;
  lessonId: string;
  userId: string;
  parentId: string | null;
  textContent: string;
  createdAt: string;
  updatedAt: string;
  replies?: BackendDiscussion[];
}

export interface BackendNotification {
  id: string;
  userId: string;
  title: string;
  textMsg: string;
  isRead: boolean;
  type?: string | null;
  courseId?: string | null;
  lessonId?: string | null;
  createdAt: string;
}

export type ReportTargetType = "course" | "lesson" | "discussion";
export type ReportStatus = "pending" | "reviewed" | "resolved" | "dismissed";

export interface BackendModerationReport {
  id: string;
  reporterId: string;
  reporterName?: string | null;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details?: string | null;
  status: ReportStatus;
  resolutionNote?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateModerationReportPayload {
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  details?: string;
}

export interface UpdateModerationReportPayload {
  status: ReportStatus;
  resolutionNote?: string;
}

// -------------------------------------------------------------
// M3: Assessment (MCQ Quiz) Types
// -------------------------------------------------------------
export interface BackendQuizOption {
  id?: string;
  label?: string;
  text: string;
}

export interface BackendQuizQuestion {
  id: string;
  lessonId: string;
  question: string;
  options: Array<string | BackendQuizOption>;
  correctOptionIndex?: number | null;
  explanation?: string | null;
  points?: number;
  orderIndex: number;
  createdAt: string;
  updatedAt?: string;
}

export interface BackendLessonQuiz {
  lessonId: string;
  passingScore: number;
  totalPoints: number;
  questions: BackendQuizQuestion[];
  latestAttempt?: BackendQuizAttempt | null;
}

export interface BackendQuizAnswerDetail {
  questionId: string;
  selectedOptionIndex: number;
  correctOptionIndex: number;
  isCorrect: boolean;
  pointsEarned: number;
  explanation?: string | null;
}

export interface BackendQuizAttempt {
  id: string;
  lessonId: string;
  learnerId: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  answers: BackendQuizAnswerDetail[];
  submittedAt: string;
}

export interface CreateQuizQuestionPayload {
  question: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string | null;
  points?: number;
  orderIndex?: number;
}

export interface UpdateQuizQuestionPayload {
  question?: string;
  options?: string[];
  correctOptionIndex?: number;
  explanation?: string | null;
  points?: number;
  orderIndex?: number;
}

export interface SubmitQuizAnswerPayload {
  questionId: string;
  selectedOptionIndex: number;
}

export interface SubmitQuizPayload {
  answers: SubmitQuizAnswerPayload[];
}

// -------------------------------------------------------------
// M6: Coding Assignment & Docker Sandbox Code Judge Types
// -------------------------------------------------------------
export type BackendCodingLanguage =
  | "javascript"
  | "typescript"
  | "python"
  | "cpp"
  | "java"
  | "go"
  | (string & {});

export type BackendJudgeJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "failed";

export type BackendJudgeVerdict =
  | "accepted"
  | "wrong_answer"
  | "compile_error"
  | "runtime_error"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "internal_error";

export interface BackendCodingTestCase {
  id: string;
  assignmentId: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points?: number;
  orderIndex: number;
  createdAt?: string;
}

export interface BackendCodingAssignment {
  id: string;
  lessonId: string;
  title: string;
  description: string;
  supportedLanguages: BackendCodingLanguage[];
  starterCode: Record<string, string> | string | null;
  timeLimitMs: number;
  memoryLimitMb: number;
  passingScore: number;
  maxScore?: number;
  testCases: BackendCodingTestCase[];
  createdAt: string;
  updatedAt?: string;
}

export interface BackendTestCaseExecutionResult {
  testCaseId: string;
  passed: boolean;
  status: BackendJudgeVerdict;
  input?: string | null;
  expectedOutput?: string | null;
  actualOutput?: string | null;
  stdout?: string | null;
  stderr?: string | null;
  executionTimeMs?: number | null;
  memoryUsedKb?: number | null;
  isHidden?: boolean;
}

export interface BackendJudgeJob {
  jobId: string;
  submissionId?: string | null;
  assignmentId: string;
  status: BackendJudgeJobStatus;
  verdict?: BackendJudgeVerdict | null;
  score?: number | null;
  maxScore?: number | null;
  passedCount?: number | null;
  totalCount?: number | null;
  passed?: boolean | null;
  compileError?: string | null;
  stdout?: string | null;
  stderr?: string | null;
  executionTimeMs?: number | null;
  memoryUsedKb?: number | null;
  testCaseResults?: BackendTestCaseExecutionResult[];
  createdAt?: string;
  completedAt?: string | null;
}

export interface BackendCodeSubmission {
  id: string;
  jobId: string;
  assignmentId: string;
  lessonId: string;
  learnerId: string;
  language: BackendCodingLanguage;
  sourceCode: string;
  status: BackendJudgeJobStatus;
  verdict?: BackendJudgeVerdict | null;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  passed: boolean;
  compileError?: string | null;
  stdout?: string | null;
  stderr?: string | null;
  executionTimeMs?: number | null;
  memoryUsedKb?: number | null;
  testCaseResults: BackendTestCaseExecutionResult[];
  feedback?: string | null;
  submittedAt: string;
  gradedAt?: string | null;
}

export interface BackendAssessmentSubmission {
  id: string;
  type: "mcq" | "code";
  courseId: string;
  lessonId: string;
  lessonTitle?: string | null;
  learnerId: string;
  learnerName?: string | null;
  learnerEmail?: string | null;
  status: BackendJudgeJobStatus | "graded";
  verdict?: BackendJudgeVerdict | null;
  score: number;
  maxScore: number;
  passed: boolean;
  language?: BackendCodingLanguage | null;
  sourceCode?: string | null;
  testCaseResults?: BackendTestCaseExecutionResult[];
  quizAnswers?: BackendQuizAnswerDetail[];
  feedback?: string | null;
  submittedAt: string;
  gradedAt?: string | null;
}

export interface CreateCodingTestCasePayload {
  input: string;
  expectedOutput: string;
  isHidden?: boolean;
  points?: number;
  orderIndex?: number;
}

export interface UpdateCodingTestCasePayload {
  input?: string;
  expectedOutput?: string;
  isHidden?: boolean;
  points?: number;
  orderIndex?: number;
}

export interface CreateCodingAssignmentPayload {
  title: string;
  description: string;
  supportedLanguages: BackendCodingLanguage[];
  starterCode?: Record<string, string> | string | null;
  timeLimitMs?: number;
  memoryLimitMb?: number;
  passingScore?: number;
  testCases?: CreateCodingTestCasePayload[];
}

export interface UpdateCodingAssignmentPayload {
  title?: string;
  description?: string;
  supportedLanguages?: BackendCodingLanguage[];
  starterCode?: Record<string, string> | string | null;
  timeLimitMs?: number;
  memoryLimitMb?: number;
  passingScore?: number;
}

export interface SubmitCodePayload {
  language: BackendCodingLanguage;
  sourceCode: string;
}

export interface ListSubmissionsQuery {
  page?: number;
  limit?: number;
  type?: "mcq" | "code";
  status?: BackendJudgeJobStatus | "graded";
  lessonId?: string;
}

export interface GradeSubmissionPayload {
  score?: number;
  passed?: boolean;
  feedback?: string | null;
}

// -------------------------------------------------------------
// M4: RAG AI Tutor Types
// -------------------------------------------------------------
export type BackendRagMessageRole = "user" | "assistant";
export type BackendRagAnswerStatus = "answered" | "out_of_scope";
export type BackendRagFeedbackRating = "helpful" | "unhelpful";

export interface BackendRagCitation {
  id?: string;
  materialId?: string | null;
  lessonId?: string | null;
  courseId?: string | null;
  title?: string | null;
  materialTitle?: string | null;
  snippet?: string | null;
  excerpt?: string | null;
  content?: string | null;
  pageNumber?: number | null;
  section?: string | null;
  chunkIndex?: number | null;
  score?: number | null;
  metadata?: {
    materialId?: string;
    lessonId?: string;
    courseId?: string;
    title?: string;
    pageNumber?: number;
    section?: string;
    chunkIndex?: number;
  } | null;
}

export interface BackendRagMessage {
  id: string;
  conversationId: string;
  role: BackendRagMessageRole;
  content: string;
  status?: BackendRagAnswerStatus | null;
  citations?: BackendRagCitation[] | null;
  feedback?: BackendRagFeedbackRating | null;
  createdAt: string;
}

export interface BackendRagConversation {
  id: string;
  courseId: string;
  lessonId?: string | null;
  title?: string | null;
  messages?: BackendRagMessage[] | null;
  createdAt: string;
  updatedAt?: string | null;
}

export interface CreateRagConversationPayload {
  courseId: string;
  lessonId?: string;
  title?: string;
}

export interface ListRagConversationsQuery {
  courseId?: string;
  lessonId?: string;
  page?: number;
  limit?: number;
}

export interface SendRagMessagePayload {
  content: string;
  lessonId?: string;
}

export interface SendRagMessageResponse {
  userMessage?: BackendRagMessage;
  assistantMessage?: BackendRagMessage;
  message?: BackendRagMessage;
}

export interface SubmitRagFeedbackPayload {
  rating: BackendRagFeedbackRating;
  comment?: string;
}

export interface BackendRagFeedbackResult {
  messageId: string;
  rating: BackendRagFeedbackRating;
  createdAt?: string;
}



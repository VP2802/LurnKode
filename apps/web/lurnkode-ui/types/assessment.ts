export type CodingLanguage =
  | "javascript"
  | "typescript"
  | "python"
  | "cpp"
  | "java"
  | "go"
  | (string & {});

export type JudgeJobStatus = "queued" | "running" | "completed" | "failed";

export type JudgeVerdict =
  | "accepted"
  | "wrong_answer"
  | "compile_error"
  | "runtime_error"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "internal_error";

export interface QuizOption {
  id: string;
  label: string;
  text: string;
}

export interface QuizQuestion {
  id: string;
  lessonId: string;
  question: string;
  options: QuizOption[];
  correctOptionIndex?: number;
  explanation?: string;
  points: number;
  orderIndex: number;
}

export interface QuizQuestionResult {
  questionId: string;
  selectedOptionIndex: number;
  correctOptionIndex: number;
  isCorrect: boolean;
  pointsEarned: number;
  explanation?: string;
}

export interface QuizAttempt {
  id: string;
  lessonId: string;
  learnerId: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  answers: QuizQuestionResult[];
  submittedAt: string;
}

export interface LessonQuiz {
  lessonId: string;
  passingScore: number;
  totalPoints: number;
  questions: QuizQuestion[];
  latestAttempt?: QuizAttempt;
}

export interface CodingTestCase {
  id: string;
  assignmentId: string;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
  orderIndex: number;
}

export interface CodingAssignment {
  id: string;
  lessonId: string;
  title: string;
  description: string;
  supportedLanguages: CodingLanguage[];
  starterCodeByLanguage: Record<string, string>;
  timeLimitMs: number;
  memoryLimitMb: number;
  passingScore: number;
  maxScore: number;
  testCases: CodingTestCase[];
  createdAt: string;
  updatedAt?: string;
}

export interface TestCaseExecutionResult {
  testCaseId: string;
  passed: boolean;
  status: JudgeVerdict;
  input?: string;
  expectedOutput?: string;
  actualOutput?: string;
  stdout?: string;
  stderr?: string;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  isHidden: boolean;
}

export interface JudgeJobResult {
  jobId: string;
  submissionId?: string;
  assignmentId: string;
  status: JudgeJobStatus;
  verdict?: JudgeVerdict;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  passed: boolean;
  compileError?: string;
  stdout?: string;
  stderr?: string;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  testCaseResults: TestCaseExecutionResult[];
  createdAt?: string;
  completedAt?: string;
}

export interface CodeSubmission {
  id: string;
  jobId: string;
  assignmentId: string;
  lessonId: string;
  learnerId: string;
  language: CodingLanguage;
  sourceCode: string;
  status: JudgeJobStatus;
  verdict?: JudgeVerdict;
  score: number;
  maxScore: number;
  passedCount: number;
  totalCount: number;
  passed: boolean;
  compileError?: string;
  stdout?: string;
  stderr?: string;
  executionTimeMs?: number;
  memoryUsedKb?: number;
  testCaseResults: TestCaseExecutionResult[];
  feedback?: string;
  submittedAt: string;
  gradedAt?: string;
}

export interface AssessmentSubmissionSummary {
  id: string;
  type: "mcq" | "code";
  courseId: string;
  lessonId: string;
  lessonTitle: string;
  learnerId: string;
  learnerName: string;
  learnerEmail?: string;
  status: JudgeJobStatus | "graded";
  verdict?: JudgeVerdict;
  score: number;
  maxScore: number;
  passed: boolean;
  language?: CodingLanguage;
  sourceCode?: string;
  testCaseResults: TestCaseExecutionResult[];
  quizAnswers: QuizQuestionResult[];
  feedback?: string;
  submittedAt: string;
  gradedAt?: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

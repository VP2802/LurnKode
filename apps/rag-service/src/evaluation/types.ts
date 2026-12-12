import type {
  CourseAnswer,
  AnswerDiagnostic,
} from "../services/answerService.ts";
import type { RetrievedChunk } from "../domain/retrieval.ts";

export interface EvaluationCase {
  id: string;
  group: string;
  split: "calibration" | "test";
  courseId: string;
  question: string;
  expectedStatus: "answered" | "out_of_scope";
  referenceAnswer: string;
  evidence: { quote: string; materialId?: string }[];
}
export interface EvaluationDataset {
  id: string;
  provenance: "authored" | "learner" | "mixed";
  cases: EvaluationCase[];
}
export interface Observation {
  retrievalMode?: "overview" | "material";
  caseId: string;
  hits: RetrievedChunk[];
  answer?: CourseAnswer;
  error?: string;
  durationMs?: number;
  retrievalCompleted?: boolean;
  generationCompleted?: boolean;
  diagnostic?: AnswerDiagnostic;
  errorCode?: string;
}
export interface EvaluationRun {
  continuedFrom?: { runHash: string; retainedCaseIds: string[] };
  datasetId: string;
  datasetHash: string;
  mode: "live";
  createdAt: string;
  topK: number;
  answerThreshold: number;
  config: unknown;
  observations: Observation[];
}
export interface HumanReview {
  caseId: string;
  correctness: 0 | 1 | null;
  faithfulness: 0 | 1 | null;
  relevance: 0 | 1 | null;
  notes: string;
}

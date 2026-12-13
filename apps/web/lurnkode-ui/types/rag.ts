export type RagMessageRole = "user" | "assistant";

export type RagAnswerStatus = "answered" | "out_of_scope";

export type RagFeedbackRating = "helpful" | "unhelpful";

export interface RagCitation {
  id: string;
  materialId?: string;
  lessonId?: string;
  courseId?: string;
  title: string;
  snippet: string;
  pageNumber?: number;
  section?: string;
  chunkIndex?: number;
  score?: number;
}

export interface RagMessage {
  id: string;
  conversationId: string;
  role: RagMessageRole;
  content: string;
  status?: RagAnswerStatus;
  citations: RagCitation[];
  feedback?: RagFeedbackRating;
  createdAt: string;
}

export interface RagConversation {
  id: string;
  courseId: string;
  lessonId?: string;
  title?: string;
  messages: RagMessage[];
  createdAt: string;
  updatedAt: string;
}

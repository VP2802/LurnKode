/**
 * @file lib/api/rag.ts
 * @description Client adapter connecting LurnKode Web UI (M5) with M4 RAG AI Tutor
 * through the M1 API Gateway (`/api/backend/api/v1/rag/*`) using real M1 Bearer JWTs.
 */

import { apiClient } from "./client";

export interface RagCitation {
  chunkId?: string;
  materialId?: string;
  materialTitle?: string;
  lessonTitle?: string;
  excerpt?: string;
  quote?: string;
}

export interface RagMessage {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  status?: "answered" | "out_of_scope" | string;
  citations?: RagCitation[];
  createdAt?: string;
}

export interface RagConversation {
  id: string;
  learnerId?: string;
  courseId: string;
  title?: string | null;
  archived?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

interface RagEnvelope<T> {
  success: boolean;
  data: T;
}

const RAG_PREFIX = "/api/v1/rag";

export const ragApi = {
  async listConversations(): Promise<RagConversation[]> {
    const res = await apiClient<RagConversation[]>(
      `${RAG_PREFIX}/conversations`,
    );
    return Array.isArray(res) ? res : [];
  },

  async createConversation(
    courseId: string,
    title?: string,
  ): Promise<RagConversation> {
    return apiClient<RagConversation>(`${RAG_PREFIX}/conversations`, {
      method: "POST",
      body: JSON.stringify({ courseId, title: title ?? null }),
    });
  },

  async listMessages(conversationId: string): Promise<RagMessage[]> {
    const res = await apiClient<RagMessage[]>(
      `${RAG_PREFIX}/conversations/${encodeURIComponent(conversationId)}/messages`,
    );
    return Array.isArray(res) ? res : [];
  },

  async askQuestion(
    conversationId: string,
    question: string,
  ): Promise<RagMessage> {
    const res = await apiClient<{ message?: RagMessage } & Partial<RagMessage>>(
      `${RAG_PREFIX}/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: "POST",
        body: JSON.stringify({ question }),
      },
    );
    if (res?.message) return res.message;
    return res as RagMessage;
  },

  async sendFeedback(
    messageId: string,
    rating: "helpful" | "unhelpful",
  ): Promise<void> {
    await apiClient<{ rating: string }>(
      `${RAG_PREFIX}/messages/${encodeURIComponent(messageId)}/feedback`,
      {
        method: "POST",
        body: JSON.stringify({ rating }),
      },
    );
  },
};

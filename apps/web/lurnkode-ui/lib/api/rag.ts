import { apiClient, apiClientWithMeta } from "./client";
import {
  ApiMeta,
  BackendRagConversation,
  BackendRagFeedbackResult,
  BackendRagMessage,
  CreateRagConversationPayload,
  ListRagConversationsQuery,
  SendRagMessagePayload,
  SendRagMessageResponse,
  SubmitRagFeedbackPayload,
} from "./types";

export function getRagApiBaseUrl(): string | undefined {
  const configured =
    typeof window === "undefined"
      ? process.env.INTERNAL_RAG_API_URL || process.env.NEXT_PUBLIC_RAG_API_URL
      : process.env.NEXT_PUBLIC_RAG_API_URL;

  const normalized = configured?.trim().replace(/\/+$/, "");
  return normalized || undefined;
}

function getRagRequestConfig(path: string): {
  endpoint: string;
  baseUrl?: string;
} {
  const ragBaseUrl = getRagApiBaseUrl();
  if (ragBaseUrl) {
    return { endpoint: path, baseUrl: ragBaseUrl };
  }
  return { endpoint: `/api/v1/rag${path}` };
}

/**
 * M4 (RAG AI Tutor) API client
 */
export const ragApi = {
  createConversation(
    payload: CreateRagConversationPayload
  ): Promise<BackendRagConversation> {
    const { endpoint, baseUrl } = getRagRequestConfig("/conversations");
    return apiClient<BackendRagConversation>(endpoint, {
      method: "POST",
      baseUrl,
      body: JSON.stringify(payload),
    });
  },

  listConversations(
    query?: ListRagConversationsQuery
  ): Promise<BackendRagConversation[]> {
    const { endpoint, baseUrl } = getRagRequestConfig("/conversations");
    return apiClient<BackendRagConversation[]>(endpoint, {
      baseUrl,
      query: query as Record<string, string | number | boolean | undefined | null>,
    });
  },

  listConversationsWithMeta(
    query?: ListRagConversationsQuery
  ): Promise<{ data: BackendRagConversation[]; meta?: ApiMeta }> {
    const { endpoint, baseUrl } = getRagRequestConfig("/conversations");
    return apiClientWithMeta<BackendRagConversation[]>(endpoint, {
      baseUrl,
      query: query as Record<string, string | number | boolean | undefined | null>,
    });
  },

  listMessages(conversationId: string): Promise<BackendRagMessage[]> {
    const { endpoint, baseUrl } = getRagRequestConfig(
      `/conversations/${encodeURIComponent(conversationId)}/messages`
    );
    return apiClient<BackendRagMessage[]>(endpoint, { baseUrl });
  },

  sendMessage(
    conversationId: string,
    payload: SendRagMessagePayload
  ): Promise<SendRagMessageResponse | BackendRagMessage> {
    const { endpoint, baseUrl } = getRagRequestConfig(
      `/conversations/${encodeURIComponent(conversationId)}/messages`
    );
    return apiClient<SendRagMessageResponse | BackendRagMessage>(endpoint, {
      method: "POST",
      baseUrl,
      body: JSON.stringify(payload),
    });
  },

  submitFeedback(
    messageId: string,
    payload: SubmitRagFeedbackPayload
  ): Promise<BackendRagFeedbackResult> {
    const { endpoint, baseUrl } = getRagRequestConfig(
      `/messages/${encodeURIComponent(messageId)}/feedback`
    );
    return apiClient<BackendRagFeedbackResult>(endpoint, {
      method: "POST",
      baseUrl,
      body: JSON.stringify(payload),
    });
  },
};

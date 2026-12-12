import { afterEach, describe, expect, it, mock } from "bun:test";
import { ragApi } from "./rag";

describe("api/rag", () => {
  const originalFetch = globalThis.fetch;
  const originalPublicRagUrl = process.env.NEXT_PUBLIC_RAG_API_URL;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    if (originalPublicRagUrl === undefined) {
      delete process.env.NEXT_PUBLIC_RAG_API_URL;
    } else {
      process.env.NEXT_PUBLIC_RAG_API_URL = originalPublicRagUrl;
    }
  });

  it("calls default /api/v1/rag endpoints when NEXT_PUBLIC_RAG_API_URL is unset", async () => {
    delete process.env.NEXT_PUBLIC_RAG_API_URL;
    const calls: Array<{ url: string; method: string; body?: string }> = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? "GET",
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      return new Response(
        JSON.stringify({
          data: {
            id: "conv-1",
            courseId: "course-1",
            createdAt: "2026-01-01T00:00:00Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    await ragApi.createConversation({ courseId: "course-1", title: "Intro" });
    await ragApi.listConversations({ limit: 10, offset: 0 });
    await ragApi.sendMessage("conv-1", { content: "What is recursion?" });
    await ragApi.submitFeedback("msg-1", { rating: "helpful" });

    expect(calls[0].url).toBe("/api/backend/api/v1/rag/conversations");
    expect(calls[0].method).toBe("POST");
    expect(calls[1].url).toBe("/api/backend/api/v1/rag/conversations?limit=10&offset=0");
    expect(calls[2].url).toBe("/api/backend/api/v1/rag/conversations/conv-1/messages");
    expect(calls[3].url).toBe("/api/backend/api/v1/rag/messages/msg-1/feedback");
    expect(calls[3].body).toBe(JSON.stringify({ rating: "helpful" }));
  });

  it("uses NEXT_PUBLIC_RAG_API_URL as custom baseUrl when configured", async () => {
    process.env.NEXT_PUBLIC_RAG_API_URL = "http://localhost:8004/";
    let capturedUrl = "";

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      capturedUrl = String(input);
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    await ragApi.listMessages("conv 1");
    expect(capturedUrl).toBe("http://localhost:8004/conversations/conv%201/messages");
  });
});

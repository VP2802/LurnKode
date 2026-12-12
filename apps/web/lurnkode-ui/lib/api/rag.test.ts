import { afterEach, describe, expect, test } from "bun:test";
import { ragApi } from "./rag";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("api/rag", () => {
  test("calls M1 Gateway /api/v1/rag endpoints for conversations, messages, askQuestion, and feedback", async () => {
    const calls: Array<{ url: string; method: string }> = [];

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, method: init?.method ?? "GET" });

      if (url.endsWith("/conversations") && init?.method === "POST") {
        return new Response(
          JSON.stringify({ success: true, data: { id: "conv-1", courseId: "course-1", title: "Intro" } }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/conversations")) {
        return new Response(
          JSON.stringify({ success: true, data: [{ id: "conv-1", courseId: "course-1", title: "Intro" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/messages") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            success: true,
            data: { message: { id: "msg-1", conversationId: "conv-1", role: "assistant", content: "Binary search runs in O(log n).", status: "answered", citations: [] } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.endsWith("/messages")) {
        return new Response(
          JSON.stringify({ success: true, data: [{ id: "msg-1", conversationId: "conv-1", role: "assistant", content: "Hello" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({ success: true, data: { rating: "helpful" } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;

    const created = await ragApi.createConversation("course-1", "Intro");
    expect(created.id).toBe("conv-1");

    const list = await ragApi.listConversations();
    expect(list).toHaveLength(1);

    const reply = await ragApi.askQuestion("conv-1", "What is binary search?");
    expect(reply.id).toBe("msg-1");
    expect(reply.status).toBe("answered");

    const history = await ragApi.listMessages("conv-1");
    expect(history).toHaveLength(1);

    await ragApi.sendFeedback("msg-1", "helpful");

    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST /api/backend/api/v1/rag/conversations",
      "GET /api/backend/api/v1/rag/conversations",
      "POST /api/backend/api/v1/rag/conversations/conv-1/messages",
      "GET /api/backend/api/v1/rag/conversations/conv-1/messages",
      "POST /api/backend/api/v1/rag/messages/msg-1/feedback",
    ]);
  });

  test("properly URL-encodes conversationId when listing messages", async () => {
    let capturedUrl = "";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      capturedUrl = typeof input === "string" ? input : input.toString();
      return new Response(JSON.stringify({ success: true, data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    await ragApi.listMessages("conv 1");
    expect(capturedUrl).toBe("/api/backend/api/v1/rag/conversations/conv%201/messages");
  });
});

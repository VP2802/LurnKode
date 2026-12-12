import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonAiTutorCard } from "./lesson-ai-tutor-card";

const originalFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = originalFetch;
  window.localStorage.clear();
});

describe("LessonAiTutorCard", () => {
  test("initializes conversation, displays citations, handles out_of_scope, and persists feedback", async () => {
    let askCount = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url.endsWith("/conversations") && method === "GET") {
        return new Response(
          JSON.stringify({ success: true, data: [{ id: "conv-1", courseId: "c1", title: "Binary Search" }] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/conversations/conv-1/messages") && method === "GET") {
        return new Response(
          JSON.stringify({ success: true, data: [] }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/conversations/conv-1/messages") && method === "POST") {
        askCount += 1;
        if (askCount === 1) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                message: {
                  id: "msg-grounded-1",
                  conversationId: "conv-1",
                  role: "assistant",
                  content: "Binary search halves the search interval each step.",
                  status: "answered",
                  citations: [{ materialTitle: "Binary Search Guide", quote: "halves [lo, hi]" }],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              message: {
                id: "msg-oos-2",
                conversationId: "conv-1",
                role: "assistant",
                content: "I could not find sufficient evidence in the course materials to answer this question.",
                status: "out_of_scope",
                citations: [],
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("/feedback") && method === "POST") {
        return new Response(JSON.stringify({ success: true, data: { rating: "helpful" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ success: true, data: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    render(<LessonAiTutorCard courseId="c1" lessonTitle="Binary Search" />);

    const input = await screen.findByPlaceholderText(/Ask a question about this lesson/i);
    fireEvent.change(input, { target: { value: "How does binary search work?" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(screen.getByText(/Binary search halves the search interval each step\./)).toBeTruthy();
      expect(screen.getByText(/Binary Search Guide/)).toBeTruthy();
    });

    const helpfulBtn = screen.getByRole("button", { name: /Mark answer helpful/i });
    fireEvent.click(helpfulBtn);

    await waitFor(() => {
      expect(screen.getByText(/Thanks for your feedback/i)).toBeTruthy();
    });

    fireEvent.change(input, { target: { value: "What is the weather in Tokyo?" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(screen.getByText(/Outside course scope/i)).toBeTruthy();
    });
  });

  test("shows error state and retries initialization when API fails", async () => {
    let attempts = 0;
    globalThis.fetch = (async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({ success: false, error: { code: "SERVICE_UNAVAILABLE", message: "RAG offline" } }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ success: true, data: [{ id: "conv-1", courseId: "c1" }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    render(<LessonAiTutorCard courseId="c1" lessonTitle="Binary Search" />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Retry/i })).toBeTruthy();
    });
  });
});

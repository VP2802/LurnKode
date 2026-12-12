import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LessonAiTutorCard } from "./lesson-ai-tutor-card";

describe("LessonAiTutorCard", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    localStorage.clear();
  });

  it("initializes conversation, displays citations, handles out_of_scope, and submits feedback", async () => {
    let feedbackCalled = false;

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";

      if (url.includes("/rag/conversations") && method === "GET") {
        return new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/rag/conversations") && method === "POST") {
        return new Response(
          JSON.stringify({
            data: {
              id: "conv-1",
              courseId: "c-1",
              title: "Binary Search",
              createdAt: "2026-01-01T00:00:00Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/rag/conversations/conv-1/messages") && method === "POST") {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          question?: string;
          content?: string;
        };
        const promptText = body.question ?? body.content ?? "";
        if (promptText.includes("weather")) {
          return new Response(
            JSON.stringify({
              data: {
                assistantMessage: {
                  id: "msg-oos",
                  conversationId: "conv-1",
                  role: "assistant",
                  content: "I can only answer questions grounded in this course.",
                  status: "out_of_scope",
                  citations: [],
                  createdAt: "2026-01-01T00:00:02Z",
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(
          JSON.stringify({
            data: {
              assistantMessage: {
                id: "msg-ans",
                conversationId: "conv-1",
                role: "assistant",
                content: "Binary search halves the search interval each step.",
                status: "answered",
                citations: [
                  {
                    id: "cit-1",
                    title: "Lecture 2: Binary Search",
                    lessonId: "l-2",
                    courseId: "c-1",
                    snippet: "Time complexity is O(log n).",
                  },
                ],
                createdAt: "2026-01-01T00:00:01Z",
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/rag/messages/msg-ans/feedback") && method === "POST") {
        feedbackCalled = true;
        return new Response(
          JSON.stringify({
            data: { messageId: "msg-ans", rating: "helpful" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ data: null }), { status: 404 });
    }) as unknown as typeof fetch;

    render(
      <LessonAiTutorCard
        courseId="c-1"
        lessonId="l-1"
        lessonTitle="Binary Search"
      />
    );

    const input = await screen.findByPlaceholderText(
      /ask a question about this lesson/i
    );
    await waitFor(() => {
      expect(input).not.toBeDisabled();
    });
    const form = input.closest("form");
    expect(form).not.toBeNull();

    fireEvent.change(input, { target: { value: "What is the time complexity?" } });
    fireEvent.submit(form!);

    expect(
      await screen.findByText("Binary search halves the search interval each step.")
    ).toBeInTheDocument();
    expect(screen.getByText("Lecture 2: Binary Search")).toBeInTheDocument();
    expect(screen.getByText(/Time complexity is O\(log n\)/)).toBeInTheDocument();

    const helpfulBtn = screen.getByRole("button", { name: /mark answer helpful/i });
    fireEvent.click(helpfulBtn);
    await waitFor(() => {
      expect(feedbackCalled).toBe(true);
    });

    fireEvent.change(input, { target: { value: "What is the weather today?" } });
    fireEvent.submit(form!);

    expect(await screen.findByText(/Outside course scope/i)).toBeInTheDocument();
  });

  it("shows error state and retries initialization when API fails", async () => {
    let attempts = 0;

    globalThis.fetch = mock(async () => {
      attempts += 1;
      if (attempts === 1) {
        return new Response(
          JSON.stringify({
            error: { code: "SERVICE_UNAVAILABLE", message: "RAG offline" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    render(
      <LessonAiTutorCard
        courseId="c-1"
        lessonId="l-1"
        lessonTitle="Binary Search"
      />
    );

    expect(await screen.findByText("RAG offline")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    await waitFor(() => {
      expect(attempts).toBeGreaterThanOrEqual(2);
    });
  });
});

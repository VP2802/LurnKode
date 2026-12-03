import { expect, test } from "bun:test";
import { buildConversationContext } from "../src/services/conversationContext.ts";
import type { StoredMessage } from "../src/domain/conversation.ts";
const message = (
  role: "user" | "assistant",
  content: string,
  conversationId = "conversation",
): StoredMessage => ({
  id: crypto.randomUUID(),
  conversationId,
  role,
  content,
  status: role === "assistant" ? "answered" : null,
  citations: [],
  rating: null,
  createdAt: new Date().toISOString(),
});
test("a follow-up retrieves using the previous topic but preserves the current question", () => {
  const result = buildConversationContext(
    "Why does it do that?",
    [
      message("user", "Explain turn_right in snippet cs1qa-dev-000073"),
      message("assistant", "It turns left three times."),
    ],
    "conversation",
  );
  expect(result.retrievalQuestion).toContain("cs1qa-dev-000073");
  expect(result.retrievalQuestion).toContain("Why does it do that?");
  expect(result.history).toHaveLength(2);
  const vietnamese = buildConversationContext(
    "Giải thích thêm về nó",
    result.history.map((t) => message(t.role, t.content)),
    "conversation",
  );
  expect(vietnamese.retrievalQuestion).toContain("cs1qa-dev-000073");
  const fresh = buildConversationContext(
    "Explain a completely different algorithm",
    result.history.map((t) => message(t.role, t.content)),
    "conversation",
  );
  expect(fresh.retrievalQuestion).toBe(
    "Explain a completely different algorithm",
  );
});
test("context excludes other conversations and stays bounded for long histories", () => {
  const messages = Array.from({ length: 100 }, (_, i) =>
    message(i % 2 ? "assistant" : "user", "x".repeat(2000)),
  );
  messages.push(message("user", "foreign secret", "another"));
  const result = buildConversationContext(
    "Explain it more",
    messages,
    "conversation",
  );
  expect(result.history.length).toBeLessThanOrEqual(8);
  expect(
    result.history.reduce((sum, t) => sum + t.content.length, 0),
  ).toBeLessThanOrEqual(6000);
  expect(JSON.stringify(result)).not.toContain("foreign secret");
  expect(result.retrievalQuestion.length).toBeLessThanOrEqual(4000);
});

import type { StoredMessage } from "../domain/conversation.ts";
import type { ConversationTurn } from "./ports/llmProvider.ts";
import { MAX_QUESTION_CHARACTERS } from "./retrievalService.ts";
export const MAX_HISTORY_MESSAGES = 8;
export const MAX_HISTORY_CHARACTERS = 6000;
const FOLLOW_UP =
  /(?:\b(?:it|this|that|these|those|above|again|more)\b|(?:^|\s)(?:nó|đó|này|trên|tiếp|vậy)(?=\s|[?!.,]|$)|giải thích thêm|^(?:why|tại sao)\??$)/iu;

export function buildConversationContext(
  question: string,
  messages: readonly StoredMessage[],
  conversationId: string,
) {
  const history: ConversationTurn[] = [];
  let remaining = MAX_HISTORY_CHARACTERS;
  const recent = messages
    .filter(
      (m) =>
        m.conversationId === conversationId &&
        (m.role === "user" || m.role === "assistant"),
    )
    .slice(-MAX_HISTORY_MESSAGES);
  for (const message of [...recent].reverse()) {
    if (remaining <= 0) break;
    const content = message.content.slice(0, remaining);
    remaining -= content.length;
    history.unshift({ role: message.role, content });
  }
  const prior = [...history].reverse().find((turn) => turn.role === "user");
  let retrievalQuestion = question;
  if (prior && FOLLOW_UP.test(question)) {
    const prefix = "Previous user question (topic only): ";
    const suffix = `\nFollow-up: ${question}`;
    const available = MAX_QUESTION_CHARACTERS - prefix.length - suffix.length;
    if (available > 0)
      retrievalQuestion =
        prefix + prior.content.slice(0, Math.min(2000, available)) + suffix;
  }
  return { history, retrievalQuestion };
}

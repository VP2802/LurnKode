"use client";

import { useState } from "react";
import { Bot, Send, ThumbsUp, ThumbsDown, BookOpen, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ragApi, type RagMessage } from "@/lib/api";

interface LessonAiTutorProps {
  courseId: string;
  courseTitle: string;
  lessonTitle: string;
}

export function LessonAiTutor({ courseId, courseTitle, lessonTitle }: LessonAiTutorProps) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<RagMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedbackSent, setFeedbackSent] = useState<Record<string, "helpful" | "unhelpful">>({});

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setError(null);
    setLoading(true);
    setInput("");

    const tempUserMsg: RagMessage = {
      id: `local-${Date.now()}`,
      conversationId: conversationId || "pending",
      role: "user",
      content: question,
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      let activeConvId = conversationId;
      if (!activeConvId) {
        const conv = await ragApi.createConversation(courseId, `${lessonTitle}`);
        activeConvId = conv.id;
        setConversationId(conv.id);
      }

      const reply = await ragApi.askQuestion(activeConvId, question);
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reach AI Tutor (M4).");
    } finally {
      setLoading(false);
    }
  };

  const handleFeedback = async (messageId: string, rating: "helpful" | "unhelpful") => {
    try {
      await ragApi.sendFeedback(messageId, rating);
      setFeedbackSent((prev) => ({ ...prev, [messageId]: rating }));
    } catch (err) {
      console.warn("[LessonAiTutor] Feedback error:", err);
    }
  };

  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow-xs overflow-hidden">
      <div className="flex items-center justify-between border-b px-4 py-3 bg-muted/30">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Course AI Tutor</h3>
            <p className="text-[11px] text-muted-foreground">
              Grounded on {courseTitle} (M4 RAG)
            </p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600">
          Live M4
        </span>
      </div>

      <div className="max-h-72 overflow-y-auto p-4 space-y-3 text-sm">
        {messages.length === 0 && (
          <p className="text-xs text-muted-foreground">
            Đặt câu hỏi về bài học <strong>{lessonTitle}</strong>. AI Tutor chỉ trả lời dựa trên tài liệu đã xuất bản của khóa học này.
          </p>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`rounded-lg p-3 text-xs leading-relaxed ${
              msg.role === "user"
                ? "bg-primary/10 text-foreground ml-6"
                : "bg-muted/50 text-foreground mr-2 border"
            }`}
          >
            {msg.role === "assistant" && msg.status === "out_of_scope" && (
              <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Out of course scope</span>
              </div>
            )}

            <p className="whitespace-pre-wrap">{msg.content}</p>

            {msg.role === "assistant" && msg.citations && msg.citations.length > 0 && (
              <div className="mt-2 pt-2 border-t space-y-1">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                  <BookOpen className="h-3 w-3" />
                  <span>Citations ({msg.citations.length})</span>
                </div>
                {msg.citations.map((c, idx) => (
                  <div key={c.chunkId || idx} className="text-[11px] text-muted-foreground truncate">
                    • {c.materialTitle || c.chunkId || `Source ${idx + 1}`}
                  </div>
                ))}
              </div>
            )}

            {msg.role === "assistant" && msg.id && !msg.id.startsWith("local-") && (
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleFeedback(msg.id, "helpful")}
                  aria-label="Helpful"
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] border transition-colors ${
                    feedbackSent[msg.id] === "helpful"
                      ? "bg-emerald-500/15 text-emerald-700 border-emerald-500/40"
                      : "hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <ThumbsUp className="h-3 w-3" />
                  <span>Helpful</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback(msg.id, "unhelpful")}
                  aria-label="Unhelpful"
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] border transition-colors ${
                    feedbackSent[msg.id] === "unhelpful"
                      ? "bg-rose-500/15 text-rose-700 border-rose-500/40"
                      : "hover:bg-muted text-muted-foreground"
                  }`}
                >
                  <ThumbsDown className="h-3 w-3" />
                  <span>Not helpful</span>
                </button>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>AI Tutor đang tra cứu tài liệu khóa học...</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">
            {error}
          </div>
        )}
      </div>

      <form onSubmit={handleAsk} className="flex items-center gap-2 border-t p-3 bg-background">
        <input
          type="text"
          name="ai-tutor-question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Hỏi AI Tutor về bài học..."
          disabled={loading}
          className="flex-1 rounded-md border bg-background px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <Button type="submit" size="sm" disabled={loading || !input.trim()} aria-label="Ask AI Tutor">
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </div>
  );
}

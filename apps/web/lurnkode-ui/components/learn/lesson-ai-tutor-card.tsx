"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Bot,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import {
  API_ERROR_CODES,
  ApiClientError,
  isRetryableApiError,
  ragApi,
  type RagConversation as ApiRagConversation,
  type RagMessage as ApiRagMessage,
} from "@/lib/api";
import type {
  RagConversation,
  RagFeedbackRating,
  RagMessage,
} from "@/types/rag";

interface LessonAiTutorCardProps {
  courseId: string;
  lessonId: string;
  lessonTitle: string;
}

function buildStarterPrompts(lessonTitle: string): string[] {
  const topic = lessonTitle.trim();
  if (!topic) {
    return [
      "Summarize the key concepts of this lesson",
      "Walk me through an example from this lesson",
      "What common mistakes should I avoid here?",
    ];
  }
  return [
    `Summarize the key concepts of "${topic}"`,
    `Walk me through an example of "${topic}"`,
    `What common mistakes should I avoid in "${topic}"?`,
  ];
}

const RAG_FEEDBACK_STORAGE_KEY = "lurnkode_rag_feedback_v1";

function loadStoredRagFeedback(): Record<string, RagFeedbackRating> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RAG_FEEDBACK_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, RagFeedbackRating>) : {};
  } catch {
    return {};
  }
}

function saveStoredRagFeedback(messageId: string, rating: RagFeedbackRating) {
  if (typeof window === "undefined") return;
  try {
    const current = loadStoredRagFeedback();
    current[messageId] = rating;
    window.localStorage.setItem(RAG_FEEDBACK_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

function formatRagErrorMessage(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (
      err.code === API_ERROR_CODES.UNAUTHORIZED ||
      err.code === API_ERROR_CODES.FORBIDDEN
    ) {
      return (
        err.message ||
        "You must be signed in and enrolled in this course to use the AI Tutor."
      );
    }
    if (isRetryableApiError(err)) {
      return (
        err.message ||
        "AI Tutor service is temporarily unavailable. Please try again."
      );
    }
    return err.message || "Unable to process your AI Tutor request.";
  }
  return "An unexpected error occurred while contacting AI Tutor.";
}

function toUiRagMessage(dto: ApiRagMessage): RagMessage {
  return {
    id: dto.id,
    conversationId: dto.conversationId,
    role: dto.role,
    content: dto.content,
    status:
      dto.status === "answered" || dto.status === "out_of_scope"
        ? dto.status
        : undefined,
    citations: (dto.citations ?? []).map((c, idx) => ({
      id: c.chunkId || `${dto.id}-cit-${idx}`,
      materialId: c.materialId,
      title: c.materialTitle || c.lessonTitle || "Course Material",
      snippet: c.excerpt || c.quote || "",
    })),
    createdAt: dto.createdAt ?? "",
  };
}

function toUiRagConversation(dto: ApiRagConversation): RagConversation {
  return {
    id: dto.id,
    courseId: dto.courseId,
    title: dto.title ?? undefined,
    messages: [],
    createdAt: dto.createdAt ?? "",
    updatedAt: dto.updatedAt ?? dto.createdAt ?? "",
  };
}

export function LessonAiTutorCard({
  courseId,
  lessonId,
  lessonTitle,
}: LessonAiTutorCardProps) {
  const [conversation, setConversation] = useState<RagConversation | null>(null);
  const [messages, setMessages] = useState<RagMessage[]>([]);
  const [initLoading, setInitLoading] = useState(true);
  const [initError, setInitError] = useState<string | null>(null);

  const [inputValue, setInputValue] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);

  const [feedbackPendingId, setFeedbackPendingId] = useState<string | null>(
    null
  );
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const tempIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const starterPrompts = buildStarterPrompts(lessonTitle);

  const initializeConversation = useCallback(async () => {
    setInitLoading(true);
    setInitError(null);
    setSendError(null);
    setFeedbackError(null);
    setLastFailedPrompt(null);

    try {
      const existingList = await ragApi.listConversations();

      if (!isMountedRef.current) return;

      const matchingConversation = existingList.find(
        (conv) => conv.courseId === courseId
      );

      let activeConversation: RagConversation;
      if (matchingConversation) {
        activeConversation = toUiRagConversation(matchingConversation);
        if (activeConversation.messages.length === 0) {
          try {
            const history = await ragApi.listMessages(activeConversation.id);
            if (!isMountedRef.current) return;
            activeConversation = {
              ...activeConversation,
              messages: history.map(toUiRagMessage),
            };
          } catch {
            // Keep conversation usable even if history endpoint returns empty/404
          }
        }
      } else {
        const created = await ragApi.createConversation(courseId, lessonTitle);
        if (!isMountedRef.current) return;
        activeConversation = toUiRagConversation(created);
      }

      const storedFeedback = loadStoredRagFeedback();
      const hydratedMessages = activeConversation.messages.map((m) => ({
        ...m,
        feedback: m.feedback ?? storedFeedback[m.id],
      }));
      setConversation({ ...activeConversation, messages: hydratedMessages });
      setMessages(hydratedMessages);
    } catch (err) {
      if (!isMountedRef.current) return;
      setConversation(null);
      setMessages([]);
      setInitError(formatRagErrorMessage(err));
    } finally {
      if (isMountedRef.current) {
        setInitLoading(false);
      }
    }
  }, [courseId, lessonId, lessonTitle]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void initializeConversation();
    }, 0);
    return () => {
      clearTimeout(timer);
    };
  }, [initializeConversation]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, sending]);

  const handleNewConversation = async () => {
    if (initLoading || sending) return;
    setInitLoading(true);
    setInitError(null);
    setSendError(null);
    setFeedbackError(null);

    try {
      const created = await ragApi.createConversation(courseId, lessonTitle);
      if (!isMountedRef.current) return;
      const adapted = toUiRagConversation(created);
      setConversation(adapted);
      setMessages(adapted.messages);
    } catch (err) {
      if (!isMountedRef.current) return;
      setInitError(formatRagErrorMessage(err));
    } finally {
      if (isMountedRef.current) {
        setInitLoading(false);
      }
    }
  };

  const handleSendMessage = async (promptText?: string) => {
    const content = (promptText ?? inputValue).trim();
    if (!content || sending || !conversation) return;

    tempIdRef.current += 1;
    const optimisticUserMsg: RagMessage = {
      id: `temp-user-${tempIdRef.current}`,
      conversationId: conversation.id,
      role: "user",
      content,
      citations: [],
      createdAt: "",
    };

    if (!promptText) {
      setInputValue("");
    }
    setSendError(null);
    setLastFailedPrompt(null);
    setSending(true);
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const rawResponse = await ragApi.askQuestion(conversation.id, content);
      if (!isMountedRef.current) return;

      const assistantMessage = toUiRagMessage(rawResponse);

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      if (!isMountedRef.current) return;
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUserMsg.id));
      setSendError(formatRagErrorMessage(err));
      setLastFailedPrompt(content);
    } finally {
      if (isMountedRef.current) {
        setSending(false);
      }
    }
  };

  const handleFeedback = async (
    messageId: string,
    rating: RagFeedbackRating
  ) => {
    if (feedbackPendingId) return;
    const targetMessage = messages.find((m) => m.id === messageId);
    if (!targetMessage || targetMessage.feedback) return;

    setFeedbackPendingId(messageId);
    setFeedbackError(null);

    try {
      await ragApi.sendFeedback(messageId, rating);
      saveStoredRagFeedback(messageId, rating);
      if (!isMountedRef.current) return;
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, feedback: rating } : m))
      );
    } catch (err) {
      if (!isMountedRef.current) return;
      setFeedbackError(formatRagErrorMessage(err));
    } finally {
      if (isMountedRef.current) {
        setFeedbackPendingId(null);
      }
    }
  };

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ai-purple/15 text-ai-purple">
            <Sparkles className="size-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate">
              AI Course Tutor
            </h3>
            <p className="text-xs text-muted-foreground truncate">
              Grounded in verified materials for {lessonTitle}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => void handleNewConversation()}
          disabled={initLoading || sending || !conversation}
          title="Start a new conversation"
        >
          <MessageSquarePlus className="size-3.5" />
          <span>New Chat</span>
        </Button>
      </div>

      {/* Body */}
      <div className="flex flex-col h-[460px]">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {initLoading ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-5 animate-spin text-ai-purple" />
              <span>Preparing AI Tutor session...</span>
            </div>
          ) : initError ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm"
            >
              <div className="flex items-center gap-2 font-medium text-destructive">
                <AlertTriangle className="size-4 shrink-0" />
                <span>Unable to start AI Tutor</span>
              </div>
              <p className="text-xs text-muted-foreground">{initError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void initializeConversation()}
              >
                <RefreshCw className="size-3.5" />
                <span>Retry</span>
              </Button>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4 space-y-4">
              <div className="flex size-11 items-center justify-center rounded-full bg-ai-purple/10 text-ai-purple">
                <Bot className="size-5" />
              </div>
              <div className="space-y-1 max-w-sm">
                <p className="text-sm font-medium text-foreground">
                  Ask anything about this lesson
                </p>
                <p className="text-xs text-muted-foreground">
                  Answers are strictly grounded in course materials with source
                  citations.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-md">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSendMessage(prompt)}
                    disabled={sending}
                    className="rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((msg) => {
                const isUser = msg.role === "user";
                const isOutOfScope =
                  !isUser &&
                  (msg.status === "out_of_scope" ||
                    (msg.status !== "answered" && msg.citations.length === 0));

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col gap-2",
                      isUser ? "items-end" : "items-start"
                    )}
                  >
                    <div
                      className={cn(
                        "max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed",
                        isUser
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-muted/40 text-foreground"
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words">
                        {msg.content}
                      </p>

                      {/* Out of scope callout */}
                      {isOutOfScope && (
                        <div
                          role="note"
                          className="mt-3 flex items-start gap-2 rounded-lg border border-ai-amber/40 bg-ai-amber/10 p-2.5 text-xs text-foreground dark:bg-ai-amber/15"
                        >
                          <AlertTriangle className="size-4 shrink-0 text-ai-amber mt-0.5" />
                          <div className="space-y-0.5">
                            <p className="font-semibold text-foreground">
                              Outside course scope
                            </p>
                            <p className="text-muted-foreground">
                              No matching course material was found for this
                              question. Try asking about concepts covered in{" "}
                              <span className="font-medium text-foreground">
                                {lessonTitle}
                              </span>
                              .
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Citations */}
                      {!isUser && msg.citations.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-border/70 pt-2.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            <BookOpen className="size-3 text-ai-purple" />
                            <span>
                              Sources ({msg.citations.length})
                            </span>
                          </div>
                          <div className="space-y-1.5">
                            {msg.citations.map((citation, idx) => {
                              const targetLessonId = citation.lessonId;
                              const targetCourseId =
                                citation.courseId || courseId;
                              const isCurrentLesson =
                                targetLessonId === lessonId;

                              return (
                                <div
                                  key={citation.id || idx}
                                  className="rounded-lg border border-border bg-card p-2 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-medium text-foreground truncate">
                                      {citation.title}
                                      {citation.section
                                        ? ` • ${citation.section}`
                                        : ""}
                                      {citation.pageNumber !== undefined
                                        ? ` (p. ${citation.pageNumber})`
                                        : ""}
                                    </span>
                                    {targetLessonId && (
                                      <Link
                                        href={`/learn/${targetCourseId}/${targetLessonId}`}
                                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                                      >
                                        <span>
                                          {isCurrentLesson
                                            ? "Current lesson"
                                            : "Open lesson"}
                                        </span>
                                        <ExternalLink className="size-3" />
                                      </Link>
                                    )}
                                  </div>
                                  {citation.snippet && (
                                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                                      &ldquo;{citation.snippet}&rdquo;
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Feedback controls */}
                    {!isUser && (
                      <div className="flex items-center gap-1.5 px-1">
                        <span className="text-[11px] text-muted-foreground mr-1">
                          {msg.feedback
                            ? "Thanks for your feedback"
                            : "Helpful?"}
                        </span>
                        <Button
                          type="button"
                          variant={
                            msg.feedback === "helpful" ? "secondary" : "ghost"
                          }
                          size="icon-xs"
                          disabled={
                            Boolean(msg.feedback) ||
                            feedbackPendingId === msg.id
                          }
                          aria-label="Mark answer helpful"
                          aria-pressed={msg.feedback === "helpful"}
                          onClick={() => void handleFeedback(msg.id, "helpful")}
                          className={cn(
                            msg.feedback === "helpful" &&
                              "text-emerald-600 dark:text-emerald-400"
                          )}
                        >
                          <ThumbsUp className="size-3" />
                        </Button>
                        <Button
                          type="button"
                          variant={
                            msg.feedback === "unhelpful" ? "secondary" : "ghost"
                          }
                          size="icon-xs"
                          disabled={
                            Boolean(msg.feedback) ||
                            feedbackPendingId === msg.id
                          }
                          aria-label="Mark answer unhelpful"
                          aria-pressed={msg.feedback === "unhelpful"}
                          onClick={() =>
                            void handleFeedback(msg.id, "unhelpful")
                          }
                          className={cn(
                            msg.feedback === "unhelpful" && "text-destructive"
                          )}
                        >
                          <ThumbsDown className="size-3" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="flex items-start">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin text-ai-purple" />
                    <span>AI Tutor is searching course materials...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Error bars */}
        {(sendError || feedbackError) && (
          <div
            role="alert"
            className="mx-4 mb-2 flex items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
          >
            <span className="truncate">{sendError || feedbackError}</span>
            {sendError && lastFailedPrompt && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => void handleSendMessage(lastFailedPrompt)}
                disabled={sending}
              >
                <RefreshCw className="size-3" />
                <span>Retry</span>
              </Button>
            )}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="border-t border-border bg-background/60 p-3"
        >
          <div className="flex items-end gap-2">
            <textarea
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSendMessage();
                }
              }}
              placeholder={
                conversation
                  ? "Ask a question about this lesson..."
                  : "AI Tutor unavailable"
              }
              disabled={!conversation || initLoading || sending}
              rows={2}
              className="flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            />
            <Button
              type="submit"
              size="icon-lg"
              disabled={
                !conversation ||
                initLoading ||
                sending ||
                !inputValue.trim()
              }
              aria-label="Send question to AI Tutor"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" />
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

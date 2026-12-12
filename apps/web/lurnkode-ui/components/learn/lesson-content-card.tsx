"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CheckCircle2, MessageSquare, BookOpen, Send, CornerDownRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { interactionsApi } from "@/lib/api/interactions";
import { useAuth } from "@/lib/auth-context";
import type { BackendDiscussion } from "@/lib/api/types";

interface Comment {
  id: string;
  author: string;
  avatar: string;
  time: string;
  content: string;
  replies?: Comment[];
}

interface LessonContentCardProps {
  lessonId: string;
  lessonIndex: string; // e.g. "1.2"
  lessonTitle: string;
  instructorName: string;
  isCompleted: boolean;
  onToggleComplete: () => void;
  markdownContent?: string;
}

function mapDiscussion(
  entry: BackendDiscussion & { authorName?: string | null; authorRole?: string | null },
  currentUserId?: string,
): Comment {
  const isMe = entry.userId === currentUserId;
  const rawName = entry.authorName?.trim() || "Learner";
  const roleSuffix =
    !isMe && entry.authorRole && entry.authorRole !== "Learner"
      ? ` (${entry.authorRole})`
      : "";
  const author = isMe ? "You" : `${rawName}${roleSuffix}`;
  const initials = isMe
    ? "ME"
    : rawName
        .split(/\s+/)
        .map((part) => part[0] || "")
        .join("")
        .slice(0, 2)
        .toUpperCase() || "U";
  return {
    id: entry.id,
    author,
    avatar: initials,
    time: new Date(entry.createdAt).toLocaleString(),
    content: entry.textContent,
    replies: (entry.replies || []).map((reply) => mapDiscussion(reply, currentUserId)),
  };
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-foreground">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("*") && tok.endsWith("*") && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return tok;
  });
}

function SafeMarkdownContent({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code block
    if (line.trim().startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <pre
          key={`code-${i}`}
          className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-emerald-400 overflow-x-auto"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line.trim());
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2 key={`h1-${i}`} className="text-lg font-bold text-foreground pt-1">
            {renderInlineMarkdown(text)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3 key={`h2-${i}`} className="text-base font-semibold text-foreground pt-2">
            {renderInlineMarkdown(text)}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={`h3-${i}`} className="text-sm font-semibold text-foreground pt-1">
            {renderInlineMarkdown(text)}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-5 space-y-1 text-foreground/90">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line.trim())) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-5 space-y-1 text-foreground/90">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineMarkdown(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith("```") &&
      !/^#{1,3}\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="text-foreground/90 leading-relaxed">
        {renderInlineMarkdown(paraLines.join(" "))}
      </p>
    );
  }

  return <div className="space-y-2.5 text-sm">{blocks}</div>;
}

export function LessonContentCard({
  lessonId,
  lessonIndex,
  lessonTitle,
  instructorName,
  isCompleted,
  onToggleComplete,
  markdownContent,
}: LessonContentCardProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"content" | "discussion">("content");
  const [commentText, setCommentText] = useState("");
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const [comments, setComments] = useState<Comment[]>([]);
  const [discussionLoading, setDiscussionLoading] = useState(false);
  const [discussionError, setDiscussionError] = useState<string | null>(null);

  const loadDiscussions = useCallback(async () => {
    setDiscussionLoading(true);
    try {
      const discussions = await interactionsApi.listLessonDiscussions(lessonId);
      setComments(discussions.map((entry) => mapDiscussion(entry, user?.id)));
      setDiscussionError(null);
    } catch {
      setComments([]);
      setDiscussionError("Discussion could not be loaded. You may need to enroll in this course.");
    } finally {
      setDiscussionLoading(false);
    }
  }, [lessonId, user?.id]);

  useEffect(() => {
    const timer = setTimeout(() => void loadDiscussions(), 0);
    return () => clearTimeout(timer);
  }, [loadDiscussions]);

  const totalCommentCount = comments.reduce(
    (acc, curr) => acc + 1 + (curr.replies?.length || 0),
    0
  );

  const displayTitle = () => {
    const trimmed = lessonTitle.trim();
    if (trimmed.startsWith(lessonIndex)) {
      return trimmed;
    }
    const clean = trimmed
      .replace(/^bài\s*\d+[:.\s-]*/i, "")
      .replace(/^lesson\s*\d+[:.\s-]*/i, "")
      .trim();
    return `${lessonIndex} ${clean}`;
  };

  const handleAddComment = async () => {
    if (!commentText.trim()) return;
    try {
      await interactionsApi.createDiscussion(lessonId, { textContent: commentText.trim() });
      setCommentText("");
      await loadDiscussions();
    } catch { setDiscussionError("Your discussion could not be posted."); }
  };

  const handleAddReply = async (parentId: string) => {
    if (!replyText.trim()) return;
    try {
      await interactionsApi.createDiscussion(lessonId, { textContent: replyText.trim(), parentId });
      setReplyingToId(null);
      setReplyText("");
      await loadDiscussions();
    } catch { setDiscussionError("Your reply could not be posted."); }
  };

  return (
    <div className="bg-card text-card-foreground rounded-xl border p-5 shadow-sm space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
            {displayTitle()}
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Instructor: <span className="font-medium text-foreground">{instructorName}</span>
          </p>
        </div>

        <Button
          variant={isCompleted ? "default" : "outline"}
          size="sm"
          onClick={onToggleComplete}
          className={`shrink-0 font-medium transition-all ${
            isCompleted
              ? "bg-emerald-600 hover:bg-emerald-700 text-white"
              : "border-input hover:bg-accent"
          }`}
        >
          {isCompleted ? (
            <>
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
              Completed
            </>
          ) : (
            <>
              <Check className="h-4 w-4 mr-1.5" />
              Mark as Completed
            </>
          )}
        </Button>
      </div>

      {/* Progress Line */}
      <div className="w-full bg-muted h-1 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            isCompleted ? "w-full bg-emerald-600" : "w-0 bg-primary/60"
          }`}
        />
      </div>

      {/* Reading Document Container */}
      <div className="rounded-lg border bg-background/50 p-4 max-h-[360px] overflow-y-auto space-y-3 text-sm leading-relaxed scrollbar-thin">
        {markdownContent ? (
          <SafeMarkdownContent content={markdownContent} />
        ) : (
          <div className="py-8 text-center space-y-2">
            <BookOpen className="h-8 w-8 mx-auto text-muted-foreground/60" />
            <h3 className="text-sm font-semibold text-foreground">
              {lessonTitle}
            </h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Lesson document content is being prepared by the instructor or integrated with video/slides. Feel free to ask questions in the discussion tab or take the quiz on the side.
            </p>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex border-b text-sm font-medium">
        <button
          onClick={() => setActiveTab("content")}
          className={`flex items-center gap-1.5 px-4 py-2 border-b-2 transition-colors ${
            activeTab === "content"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <BookOpen className="h-4 w-4" />
          Content
        </button>
        <button
          onClick={() => setActiveTab("discussion")}
          className={`flex items-center gap-1.5 px-4 py-2 border-b-2 transition-colors ${
            activeTab === "discussion"
              ? "border-primary text-primary font-semibold"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Discussion ({totalCommentCount})
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === "content" ? (
        <div className="text-xs text-muted-foreground italic py-1">
          Viewing lesson theoretical concepts. Switch to the &quot;Discussion&quot; tab to interact with your instructor and peers.
        </div>
      ) : (
        <div className="space-y-4 pt-1">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Discussions ({totalCommentCount})
            </h3>
            <p className="text-xs text-muted-foreground">
              Ask questions, share ideas, and collaborate with instructors and peers.
            </p>
          </div>

          {/* Comment Threads */}
          <div className="space-y-3">
            {discussionLoading && <p role="status" className="text-sm text-muted-foreground">Loading discussion…</p>}
            {discussionError && <div role="alert" className="text-sm text-destructive">{discussionError} <button className="underline" onClick={() => void loadDiscussions()}>Retry</button></div>}
            {!discussionLoading && !discussionError && comments.length === 0 && <p className="text-sm text-muted-foreground">No discussion posts yet.</p>}
            {comments.map((c) => (
              <div key={c.id} className="rounded-lg border bg-muted/30 p-3 space-y-2 text-xs sm:text-sm">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-6 h-6 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-[10px]">
                      {c.avatar}
                    </div>
                    <span className="font-semibold text-foreground">{c.author}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">{c.time}</span>
                </div>

                <p className="text-foreground pl-8">{c.content}</p>

                <div className="pl-8">
                  <button
                    onClick={() =>
                      setReplyingToId(replyingToId === c.id ? null : c.id)
                    }
                    className="text-[11px] text-primary hover:underline font-medium"
                  >
                    {replyingToId === c.id ? "Cancel Reply" : "Reply"}
                  </button>
                </div>

                {/* Nested Replies */}
                {c.replies && c.replies.length > 0 && (
                  <div className="pl-6 border-l-2 border-primary/30 space-y-2 mt-2">
                    {c.replies.map((reply) => (
                      <div key={reply.id} className="bg-background rounded p-2.5 space-y-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <CornerDownRight className="h-3 w-3 text-muted-foreground" />
                            <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 flex items-center justify-center font-bold text-[9px]">
                              {reply.avatar}
                            </div>
                            <span className="font-medium text-xs text-foreground">
                              {reply.author}
                            </span>
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {reply.time}
                          </span>
                        </div>
                        <p className="text-xs text-foreground pl-4">{reply.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Input Box */}
                {replyingToId === c.id && (
                  <div className="pl-6 mt-2 flex gap-2">
                    <input autoComplete="off"
                      type="text"
                      placeholder="Write a reply..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleAddReply(c.id);
                      }}
                      className="flex-1 rounded-md border bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <Button
                      size="sm"
                      className="h-7 px-3 text-xs"
                      onClick={() => handleAddReply(c.id)}
                    >
                      Send
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* New Discussion Message Input Card */}
          <div className="rounded-lg border bg-background p-3 space-y-2">
            <textarea
              rows={2}
              placeholder="Ask a question or start a discussion about this lesson..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              className="w-full resize-none border-none bg-transparent p-0 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            <div className="flex justify-end pt-1 border-t">
              <Button
                size="sm"
                onClick={handleAddComment}
                className="gap-1.5 text-xs h-8 px-3"
              >
                <Send className="h-3 w-3" />
                Post Comment
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


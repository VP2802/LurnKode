"use client";

import { useState, useEffect } from "react";
import {
  X,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  FileQuestion,
  Code2,
  AlertCircle,
  Loader2,
  Edit3,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ApiClientError,
  assessmentsApi,
  adaptBackendCodingAssignment,
  adaptBackendCodingTestCase,
  adaptBackendQuizQuestion,
} from "@/lib/api";
import {
  CodingAssignment,
  CodingLanguage,
  CodingTestCase,
  QuizQuestion,
} from "@/types/assessment";

export interface StudioLessonOption {
  id: string;
  title: string;
  chapterTitle: string;
  orderLabel: string;
}

interface QuizBuilderDialogProps {
  courseTitle: string;
  lessons: StudioLessonOption[];
  initialLessonId?: string;
  initialTab?: "mcq" | "coding";
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const ALL_LANGUAGES: Array<{ id: CodingLanguage; label: string }> = [
  { id: "python", label: "Python 3" },
  { id: "cpp", label: "C++ (GCC)" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "java", label: "Java" },
  { id: "go", label: "Go" },
];

export function QuizBuilderDialog({
  courseTitle,
  lessons,
  initialLessonId,
  initialTab = "mcq",
  isOpen,
  onClose,
  onSaved,
}: QuizBuilderDialogProps) {
  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    initialLessonId || lessons[0]?.id || ""
  );
  const [activeTab, setActiveTab] = useState<"mcq" | "coding">(initialTab);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // MCQ State
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null
  );
  const [qText, setQText] = useState("");
  const [qOptions, setQOptions] = useState<string[]>(["", "", "", ""]);
  const [qCorrectIdx, setQCorrectIdx] = useState<number>(0);
  const [qPoints, setQPoints] = useState<number>(1);
  const [qExplanation, setQExplanation] = useState("");
  const [isSavingMcq, setIsSavingMcq] = useState(false);

  // Coding Assignment State
  const [assignment, setAssignment] = useState<CodingAssignment | null>(null);
  const [codeTitle, setCodeTitle] = useState("");
  const [codeDescription, setCodeDescription] = useState("");
  const [supportedLangs, setSupportedLangs] = useState<CodingLanguage[]>([
    "python",
    "cpp",
  ]);
  const [starterCodeMap, setStarterCodeMap] = useState<Record<string, string>>({
    python: "def solve():\n    pass\n",
    cpp: "#include <iostream>\nusing namespace std;\nint main() {\n    return 0;\n}\n",
  });
  const [activeStarterLang, setActiveStarterLang] =
    useState<CodingLanguage>("python");
  const [timeLimitMs, setTimeLimitMs] = useState<number>(2000);
  const [memoryLimitMb, setMemoryLimitMb] = useState<number>(256);
  const [passingScore, setPassingScore] = useState<number>(50);
  const [isSavingCode, setIsSavingCode] = useState(false);

  // Test Case Form State
  const [testCases, setTestCases] = useState<CodingTestCase[]>([]);
  const [tcInput, setTcInput] = useState("");
  const [tcExpected, setTcExpected] = useState("");
  const [tcIsHidden, setTcIsHidden] = useState(false);
  const [tcPoints, setTcPoints] = useState<number>(10);
  const [isSavingTc, setIsSavingTc] = useState(false);

  useEffect(() => {
    if (!isOpen || !selectedLessonId) return;

    let isMounted = true;
    async function loadLessonAssessments() {
      setIsLoading(true);
      setErrorMsg(null);

      try {
        const [mcqDtos, codingDto] = await Promise.all([
          assessmentsApi.listQuizQuestions(selectedLessonId).catch(() => []),
          assessmentsApi
            .getLessonCodingAssignment(selectedLessonId)
            .catch(() => null),
        ]);

        if (!isMounted) return;

        setQuestions(
          (mcqDtos ?? [])
            .sort((a, b) => a.orderIndex - b.orderIndex)
            .map(adaptBackendQuizQuestion)
        );

        if (codingDto) {
          const adapted = adaptBackendCodingAssignment(codingDto);
          setAssignment(adapted);
          setCodeTitle(adapted.title);
          setCodeDescription(adapted.description);
          setSupportedLangs(
            adapted.supportedLanguages.length > 0
              ? adapted.supportedLanguages
              : ["python"]
          );
          setStarterCodeMap(adapted.starterCodeByLanguage);
          setActiveStarterLang(adapted.supportedLanguages[0] ?? "python");
          setTimeLimitMs(adapted.timeLimitMs);
          setMemoryLimitMb(adapted.memoryLimitMb);
          setPassingScore(adapted.passingScore);
          setTestCases(adapted.testCases);
        } else {
          setAssignment(null);
          setCodeTitle("");
          setCodeDescription("");
          setSupportedLangs(["python", "cpp"]);
          setStarterCodeMap({
            python: "",
            cpp: "",
          });
          setActiveStarterLang("python");
          setTimeLimitMs(2000);
          setMemoryLimitMb(256);
          setPassingScore(50);
          setTestCases([]);
        }
      } catch (err) {
        if (!isMounted) return;
        if (err instanceof ApiClientError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg("Failed to load lesson assessments.");
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    void loadLessonAssessments();

    return () => {
      isMounted = false;
    };
  }, [isOpen, selectedLessonId]);

  if (!isOpen) return null;

  const resetMcqForm = () => {
    setEditingQuestionId(null);
    setQText("");
    setQOptions(["", "", "", ""]);
    setQCorrectIdx(0);
    setQPoints(1);
    setQExplanation("");
  };

  const handleEditQuestion = (q: QuizQuestion) => {
    setEditingQuestionId(q.id);
    setQText(q.question);
    const opts = q.options.map((o) => o.text);
    setQOptions(opts.length >= 2 ? opts : ["", ""]);
    setQCorrectIdx(q.correctOptionIndex ?? 0);
    setQPoints(q.points);
    setQExplanation(q.explanation ?? "");
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleSaveMcqQuestion = async () => {
    if (!selectedLessonId) return;
    const trimmedOpts = qOptions.map((o) => o.trim()).filter(Boolean);
    if (!qText.trim() || trimmedOpts.length < 2) {
      setErrorMsg(
        "Please enter the question prompt and at least 2 non-empty options."
      );
      return;
    }

    const safeCorrectIdx = Math.min(qCorrectIdx, trimmedOpts.length - 1);
    setIsSavingMcq(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (editingQuestionId) {
        const updated = await assessmentsApi.updateQuizQuestion(
          editingQuestionId,
          {
            question: qText.trim(),
            options: trimmedOpts,
            correctOptionIndex: safeCorrectIdx,
            points: Number(qPoints) || 1,
            explanation: qExplanation.trim() || null,
          }
        );
        const adapted = adaptBackendQuizQuestion(updated);
        setQuestions((prev) =>
          prev.map((item) => (item.id === adapted.id ? adapted : item))
        );
        setSuccessMsg("MCQ question updated.");
      } else {
        const created = await assessmentsApi.createQuizQuestion(
          selectedLessonId,
          {
            question: qText.trim(),
            options: trimmedOpts,
            correctOptionIndex: safeCorrectIdx,
            points: Number(qPoints) || 1,
            explanation: qExplanation.trim() || null,
            orderIndex: questions.length + 1,
          }
        );
        const adapted = adaptBackendQuizQuestion(created);
        setQuestions((prev) => [...prev, adapted]);
        setSuccessMsg("MCQ question added.");
      }

      resetMcqForm();
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to save MCQ question."
      );
    } finally {
      setIsSavingMcq(false);
    }
  };

  const handleDeleteMcqQuestion = async (questionId: string) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await assessmentsApi.deleteQuizQuestion(questionId);
      setQuestions((prev) => prev.filter((q) => q.id !== questionId));
      if (editingQuestionId === questionId) resetMcqForm();
      setSuccessMsg("Question deleted.");
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to delete MCQ question."
      );
    }
  };

  const handleToggleLanguage = (lang: CodingLanguage) => {
    setSupportedLangs((prev) => {
      if (prev.includes(lang)) {
        if (prev.length <= 1) return prev;
        const next = prev.filter((l) => l !== lang);
        if (activeStarterLang === lang) {
          setActiveStarterLang(next[0]);
        }
        return next;
      }
      return [...prev, lang];
    });
  };

  const handleSaveCodingAssignment = async () => {
    if (!selectedLessonId) return;
    if (!codeTitle.trim() || !codeDescription.trim()) {
      setErrorMsg("Please provide a title and problem description.");
      return;
    }

    setIsSavingCode(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const filteredStarter: Record<string, string> = {};
    supportedLangs.forEach((lang) => {
      filteredStarter[lang] = starterCodeMap[lang] ?? "";
    });

    try {
      if (assignment) {
        const updated = await assessmentsApi.updateCodingAssignment(
          assignment.id,
          {
            title: codeTitle.trim(),
            description: codeDescription.trim(),
            supportedLanguages: supportedLangs,
            starterCode: filteredStarter,
            timeLimitMs: Number(timeLimitMs) || 2000,
            memoryLimitMb: Number(memoryLimitMb) || 256,
            passingScore: Number(passingScore) || 50,
          }
        );
        const adapted = adaptBackendCodingAssignment(updated);
        setAssignment(adapted);
        setSuccessMsg("Coding assignment updated.");
      } else {
        const created = await assessmentsApi.createCodingAssignment(
          selectedLessonId,
          {
            title: codeTitle.trim(),
            description: codeDescription.trim(),
            supportedLanguages: supportedLangs,
            starterCode: filteredStarter,
            timeLimitMs: Number(timeLimitMs) || 2000,
            memoryLimitMb: Number(memoryLimitMb) || 256,
            passingScore: Number(passingScore) || 50,
          }
        );
        const adapted = adaptBackendCodingAssignment(created);
        setAssignment(adapted);
        setTestCases(adapted.testCases);
        setSuccessMsg("Coding assignment created. You can now add test cases.");
      }
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to save coding assignment."
      );
    } finally {
      setIsSavingCode(false);
    }
  };

  const handleDeleteCodingAssignment = async () => {
    if (!assignment) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await assessmentsApi.deleteCodingAssignment(assignment.id);
      setAssignment(null);
      setTestCases([]);
      setCodeTitle("");
      setCodeDescription("");
      setSuccessMsg("Coding assignment deleted.");
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to delete coding assignment."
      );
    }
  };

  const handleAddTestCase = async () => {
    if (!assignment) return;
    if (!tcExpected.trim()) {
      setErrorMsg("Expected output is required for a test case.");
      return;
    }

    setIsSavingTc(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const created = await assessmentsApi.createTestCase(assignment.id, {
        input: tcInput,
        expectedOutput: tcExpected,
        isHidden: tcIsHidden,
        points: Number(tcPoints) || 10,
        orderIndex: testCases.length + 1,
      });
      const adapted = adaptBackendCodingTestCase(created);
      setTestCases((prev) => [...prev, adapted]);
      setTcInput("");
      setTcExpected("");
      setTcIsHidden(false);
      setTcPoints(10);
      setSuccessMsg("Test case added.");
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to add test case."
      );
    } finally {
      setIsSavingTc(false);
    }
  };

  const handleDeleteTestCase = async (testCaseId: string) => {
    setErrorMsg(null);
    try {
      await assessmentsApi.deleteTestCase(testCaseId);
      setTestCases((prev) => prev.filter((tc) => tc.id !== testCaseId));
      onSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : "Failed to delete test case."
      );
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl rounded-2xl border border-border bg-card text-card-foreground shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4 bg-muted/30">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              {activeTab === "mcq" ? (
                <FileQuestion className="size-5" />
              ) : (
                <Code2 className="size-5" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Assessment Builder
              </h2>
              <p className="text-xs text-muted-foreground">
                Course: <span className="font-semibold text-foreground">{courseTitle}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Lesson Selector & Mode Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border px-6 py-3 bg-background">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <label
              htmlFor="builder-lesson-select"
              className="text-xs font-semibold text-muted-foreground shrink-0"
            >
              Lesson:
            </label>
            <select
              id="builder-lesson-select"
              value={selectedLessonId}
              onChange={(e) => {
                setSelectedLessonId(e.target.value);
                resetMcqForm();
              }}
              className="w-full max-w-sm rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.orderLabel} {l.title} ({l.chapterTitle})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab("mcq")}
              className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                activeTab === "mcq"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <FileQuestion className="size-3.5 text-primary" />
              <span>MCQ Questions ({questions.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("coding")}
              className={`px-3 py-1.5 rounded-md transition-colors flex items-center gap-1.5 ${
                activeTab === "coding"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Code2 className="size-3.5 text-primary" />
              <span>Coding Assignment</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2"
            >
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {isLoading ? (
            <div className="py-12 text-center space-y-2">
              <Loader2 className="size-6 animate-spin text-primary mx-auto" />
              <p className="text-xs text-muted-foreground">
                Loading lesson assessments...
              </p>
            </div>
          ) : activeTab === "mcq" ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: Question Form */}
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-foreground">
                    {editingQuestionId ? "Edit MCQ Question" : "Add New MCQ Question"}
                  </h3>
                  {editingQuestionId && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={resetMcqForm}
                    >
                      Cancel Edit
                    </Button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">
                    Question Prompt
                  </label>
                  <textarea
                    rows={3}
                    value={qText}
                    onChange={(e) => setQText(e.target.value)}
                    placeholder="Enter question text..."
                    className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground">
                      Options (select the correct answer)
                    </label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setQOptions((prev) => [...prev, ""])}
                      className="gap-1 text-xs"
                    >
                      <Plus className="size-3" /> Add Option
                    </Button>
                  </div>

                  {qOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correct-option"
                        checked={qCorrectIdx === idx}
                        onChange={() => setQCorrectIdx(idx)}
                        className="accent-primary"
                        title="Mark as correct answer"
                      />
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setQOptions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? e.target.value : item
                            )
                          )
                        }
                        placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                        className="flex-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                      />
                      {qOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setQOptions((prev) =>
                              prev.filter((_, i) => i !== idx)
                            );
                            if (qCorrectIdx >= idx && qCorrectIdx > 0) {
                              setQCorrectIdx((c) => c - 1);
                            }
                          }}
                          className="p-1 text-muted-foreground hover:text-destructive"
                          title="Remove option"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground">
                      Points
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={qPoints}
                      onChange={(e) => setQPoints(Number(e.target.value))}
                      className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Explanation (optional)
                  </label>
                  <input
                    type="text"
                    value={qExplanation}
                    onChange={(e) => setQExplanation(e.target.value)}
                    placeholder="Why is this answer correct?"
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleSaveMcqQuestion}
                  disabled={isSavingMcq}
                  className="w-full gap-1.5"
                  size="sm"
                >
                  {isSavingMcq ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Save className="size-3.5" />
                  )}
                  <span>
                    {editingQuestionId ? "Update Question" : "Add Question"}
                  </span>
                </Button>
              </div>

              {/* Right: Existing Questions List */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-foreground">
                  Existing Questions ({questions.length})
                </h3>
                {questions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
                    No MCQ questions configured for this lesson yet.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                    {questions.map((q, idx) => (
                      <div
                        key={q.id}
                        className="rounded-lg border border-border bg-background p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold text-foreground">
                            Q{idx + 1}. {q.question}
                          </p>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => handleEditQuestion(q)}
                              title="Edit question"
                            >
                              <Edit3 className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => handleDeleteMcqQuestion(q.id)}
                              className="text-destructive hover:text-destructive"
                              title="Delete question"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-1 pl-2">
                          {q.options.map((opt, oIdx) => (
                            <div
                              key={opt.id}
                              className={`flex items-center gap-1.5 text-[11px] ${
                                q.correctOptionIndex === oIdx
                                  ? "text-emerald-600 dark:text-emerald-400 font-semibold"
                                  : "text-muted-foreground"
                              }`}
                            >
                              <span>{opt.label}.</span>
                              <span>{opt.text}</span>
                              {q.correctOptionIndex === oIdx && (
                                <CheckCircle2 className="size-3 shrink-0" />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* CODING ASSIGNMENT TAB */
            <div className="space-y-6">
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-foreground">
                    {assignment
                      ? "Coding Assignment Settings"
                      : "Create Coding Assignment"}
                  </h3>
                  {assignment && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={handleDeleteCodingAssignment}
                      className="text-destructive hover:text-destructive gap-1"
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete Assignment</span>
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">
                      Title
                    </label>
                    <input
                      type="text"
                      value={codeTitle}
                      onChange={(e) => setCodeTitle(e.target.value)}
                      placeholder="e.g. Two Sum in Python / C++"
                      className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-xs text-foreground"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">
                      Problem Description
                    </label>
                    <textarea
                      rows={4}
                      value={codeDescription}
                      onChange={(e) => setCodeDescription(e.target.value)}
                      placeholder="Describe inputs, outputs, constraints, and examples..."
                      className="w-full rounded-md border border-border bg-background p-2.5 text-xs text-foreground"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="text-xs font-semibold text-foreground">
                      Supported Docker Sandbox Languages
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ALL_LANGUAGES.map((lang) => {
                        const active = supportedLangs.includes(lang.id);
                        return (
                          <button
                            key={lang.id}
                            type="button"
                            onClick={() => handleToggleLanguage(lang.id)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              active
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background text-muted-foreground"
                            }`}
                          >
                            {lang.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-foreground">
                        Starter Code ({activeStarterLang})
                      </label>
                      <select
                        value={activeStarterLang}
                        onChange={(e) =>
                          setActiveStarterLang(e.target.value as CodingLanguage)
                        }
                        className="rounded border border-border bg-background px-2 py-0.5 text-xs text-foreground"
                      >
                        {supportedLangs.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={5}
                      spellCheck={false}
                      value={starterCodeMap[activeStarterLang] ?? ""}
                      onChange={(e) =>
                        setStarterCodeMap((prev) => ({
                          ...prev,
                          [activeStarterLang]: e.target.value,
                        }))
                      }
                      className="w-full rounded-md border border-border bg-zinc-950 text-zinc-100 p-2.5 font-mono text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Time Limit (ms)
                      </label>
                      <input
                        type="number"
                        min={100}
                        step={100}
                        value={timeLimitMs}
                        onChange={(e) => setTimeLimitMs(Number(e.target.value))}
                        className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Memory Limit (MB)
                      </label>
                      <input
                        type="number"
                        min={32}
                        step={32}
                        value={memoryLimitMb}
                        onChange={(e) =>
                          setMemoryLimitMb(Number(e.target.value))
                        }
                        className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Passing Score (pts)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={passingScore}
                        onChange={(e) =>
                          setPassingScore(Number(e.target.value))
                        }
                        className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleSaveCodingAssignment}
                    disabled={isSavingCode}
                    size="sm"
                    className="gap-1.5"
                  >
                    {isSavingCode ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Save className="size-3.5" />
                    )}
                    <span>
                      {assignment
                        ? "Update Coding Assignment"
                        : "Create Coding Assignment"}
                    </span>
                  </Button>
                </div>
              </div>

              {/* Test Cases Manager (requires saved assignment) */}
              {assignment && (
                <div className="rounded-xl border border-border bg-background p-4 space-y-4">
                  <h3 className="text-sm font-bold text-foreground">
                    Docker Sandbox Test Cases ({testCases.length})
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border bg-muted/20 p-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Standard Input (stdin)
                      </label>
                      <textarea
                        rows={2}
                        value={tcInput}
                        onChange={(e) => setTcInput(e.target.value)}
                        placeholder="e.g. 2 7 11 15\n9"
                        className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-foreground">
                        Expected Output (stdout)
                      </label>
                      <textarea
                        rows={2}
                        value={tcExpected}
                        onChange={(e) => setTcExpected(e.target.value)}
                        placeholder="e.g. 0 1"
                        className="w-full rounded-md border border-border bg-background p-2 font-mono text-xs text-foreground"
                      />
                    </div>
                    <div className="flex items-center gap-4 sm:col-span-2 justify-between">
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={tcIsHidden}
                            onChange={(e) => setTcIsHidden(e.target.checked)}
                            className="accent-primary"
                          />
                          <span>Hidden test case</span>
                        </label>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-muted-foreground">Points:</span>
                          <input
                            type="number"
                            min={1}
                            value={tcPoints}
                            onChange={(e) =>
                              setTcPoints(Number(e.target.value))
                            }
                            className="w-16 rounded border border-border bg-background px-2 py-0.5 text-xs text-foreground"
                          />
                        </div>
                      </div>

                      <Button
                        type="button"
                        size="xs"
                        onClick={handleAddTestCase}
                        disabled={isSavingTc}
                        className="gap-1"
                      >
                        {isSavingTc ? (
                          <Loader2 className="size-3 animate-spin" />
                        ) : (
                          <Plus className="size-3" />
                        )}
                        <span>Add Test Case</span>
                      </Button>
                    </div>
                  </div>

                  {testCases.length > 0 && (
                    <div className="space-y-2">
                      {testCases.map((tc, idx) => (
                        <div
                          key={tc.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/10 p-2.5 text-xs"
                        >
                          <div className="space-y-1 font-mono min-w-0 flex-1">
                            <div className="flex items-center gap-2 font-sans">
                              <span className="font-semibold text-foreground">
                                Test #{idx + 1}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {tc.points} pts
                              </span>
                              {tc.isHidden && (
                                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                  <EyeOff className="size-3" /> Hidden
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              In: {tc.input || "(empty)"} &rarr; Out:{" "}
                              <span className="text-foreground">
                                {tc.expectedOutput}
                              </span>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant="ghost"
                            size="xs"
                            onClick={() => handleDeleteTestCase(tc.id)}
                            className="text-destructive hover:text-destructive shrink-0"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

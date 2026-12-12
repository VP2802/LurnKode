"use client";

import { useCallback, useEffect, useState } from "react";
import { LessonContentCard } from "@/components/learn/lesson-content-card";
import { LessonSubmissionCard } from "@/components/learn/lesson-submission-card";
import { LessonQuizCard } from "@/components/learn/lesson-quiz-card";
import { LessonAiTutorCard } from "@/components/learn/lesson-ai-tutor-card";
import { LessonSwitcher } from "@/components/learn/lesson-switcher";
import { ApiClientError, enrollmentsApi } from "@/lib/api";
import { Course, Lesson, User, Material } from "@/lib/db/schema";
import { Award, Code2, Sparkles } from "lucide-react";

interface LearningViewProps {
  course: Course;
  lesson: Lesson & { displayIndex?: string };
  instructor: User;
  materials: Material[];
  allLessons: Array<Lesson & { displayIndex?: string }>;
  initialIsCompleted: boolean;
}

export function LearningView({
  course,
  lesson,
  instructor,
  materials,
  allLessons,
  initialIsCompleted,
}: LearningViewProps) {
  const [isCompleted, setIsCompleted] = useState(initialIsCompleted);
  const [hasEnrollment, setHasEnrollment] = useState(false);
  const [lastAccessedRank, setLastAccessedRank] = useState(0);
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [accessStatus, setAccessStatus] = useState<"checking" | "granted" | "denied">(
    materials.length > 0 ? "granted" : "checking",
  );
  const [assessmentTab, setAssessmentTab] = useState<"quiz" | "code" | "tutor">(
    "quiz",
  );
  const [fetchedMaterials, setFetchedMaterials] = useState<Material[]>([]);

  useEffect(() => {
    const handleOpenAiTutor = () => {
      setAssessmentTab("tutor");
    };
    window.addEventListener("lurnkode:open-ai-tutor", handleOpenAiTutor);
    return () => {
      window.removeEventListener("lurnkode:open-ai-tutor", handleOpenAiTutor);
    };
  }, []);

  // Synchronize completion status with live backend enrollment
  useEffect(() => {
    let isMounted = true;
    enrollmentsApi
      .getMyEnrollments()
      .then((myEnrollments) => {
        if (!isMounted) return;
        const myEnrollment = myEnrollments.find(
          (e) =>
            e.courseId === course.id ||
            e.courseId === course.id.replace("c-", ""),
        );
        if (myEnrollment) {
          setHasEnrollment(true);
          const currentIdx = allLessons.findIndex((l) => l.id === lesson.id);
          const lastIdx = allLessons.findIndex(
            (l) => l.id === myEnrollment.lastAccessedLessonId,
          );
          const rank = lastIdx + 1;
          setLastAccessedRank(rank);
          setIsCompleted(currentIdx !== -1 && currentIdx < rank);
        } else {
          setHasEnrollment(false);
          setLastAccessedRank(0);
          setIsCompleted(false);
        }
      })
      .catch(() => {
        if (isMounted) setHasEnrollment(false);
      });

    return () => {
      isMounted = false;
    };
  }, [course.id, lesson.id, allLessons]);

  // Auto-fetch materials if not preloaded
  useEffect(() => {
    if (materials.length === 0) {
      let isMounted = true;
      setAccessStatus("checking");
      enrollmentsApi
        .accessLesson(lesson.id)
        .then((raw) => {
          if (!isMounted) return;
          setAccessStatus("granted");
          setMaterialsError(null);
          if (raw && raw.length > 0) {
            setFetchedMaterials(
              raw.map((m) => ({
                id: m.id,
                lesson_id: m.lessonId,
                title: m.title,
                type: m.type as Material["type"],
                content: m.textContent || "",
                is_rag_source: m.isRagSource,
                created_at: m.createdAt,
              })),
            );
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          setAccessStatus("denied");
          if (
            err instanceof ApiClientError &&
            err.code === "SEQUENTIAL_PREREQUISITE_FAILED"
          ) {
            setMaterialsError(
              err.message ||
                "Previous lesson must be completed before accessing this lesson.",
            );
          } else {
            setMaterialsError(
              "Lesson content is unavailable. Enroll in the course and complete earlier lessons to unlock it.",
            );
          }
        });

      return () => {
        isMounted = false;
      };
    } else {
      setAccessStatus("granted");
    }
  }, [lesson.id, materials.length]);

  const activeMaterials = materials.length > 0 ? materials : fetchedMaterials;

  const handleToggleComplete = useCallback(async () => {
    setActionError(null);
    try {
      await enrollmentsApi.completeLesson(lesson.id);
      const currentRank =
        allLessons.findIndex((item) => item.id === lesson.id) + 1;
      setLastAccessedRank((rank) => Math.max(rank, currentRank));
      setIsCompleted(true);
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        err.code === "SEQUENTIAL_PREREQUISITE_FAILED"
      ) {
        setAccessStatus("denied");
        setMaterialsError(
          err.message ||
            "Previous lesson must be completed before marking this lesson complete.",
        );
      } else {
        setActionError(
          err instanceof Error && err.message
            ? err.message
            : "Could not mark this lesson as completed. Please try again.",
        );
      }
    }
  }, [allLessons, lesson.id]);

  const handleAssessmentPassed = useCallback(
    (passed: boolean) => {
      if (passed) {
        void handleToggleComplete();
      }
    },
    [handleToggleComplete],
  );

  const handleSequentialBlocked = useCallback((message: string) => {
    setMaterialsError(message);
  }, []);

  const cleanCourseId = course.id;
  const lessonOrderIndex = lesson.displayIndex || String(lesson.order_index);

  // Combine all markdown materials for this lesson so newly added sections are displayed
  const markdownSections = activeMaterials
    .filter((m) => m.type === "markdown")
    .map((m) => (m.content ?? "").trim())
    .filter((text) => text.length > 0);
  const materialContent =
    markdownSections.length > 0 ? markdownSections.join("\n\n---\n\n") : undefined;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Switcher & Chapter Progress */}
      <LessonSwitcher
        courseId={cleanCourseId}
        courseTitle={course.title}
        currentLessonId={lesson.id}
        allLessons={allLessons.map((l, idx) => ({
          id: l.id,
          title: l.title,
          order_index: l.order_index || idx + 1,
          displayIndex: l.displayIndex,
          is_locked: !hasEnrollment || idx + 1 > lastAccessedRank + 1,
        }))}
      />

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
        >
          {actionError}
        </div>
      )}

      {accessStatus === "checking" ? (
        <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
          Verifying lesson access...
        </div>
      ) : materialsError || accessStatus === "denied" ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300/60 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-950/20 p-6 space-y-3"
        >
          <h2 className="text-base font-bold text-amber-900 dark:text-amber-200">
            Lesson Locked
          </h2>
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {materialsError}
          </p>
          <div>
            <a
              href={`/course/${cleanCourseId}`}
              className="inline-flex items-center rounded-md border border-amber-400/70 bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent transition-colors"
            >
              Back to Course Overview
            </a>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* Left Column: Material Reader & Discussion */}
          <LessonContentCard
            lessonId={lesson.id}
            lessonIndex={lessonOrderIndex}
            lessonTitle={lesson.title}
            instructorName={instructor.name}
            isCompleted={isCompleted}
            onToggleComplete={handleToggleComplete}
            markdownContent={materialContent}
          />

          {/* Right Column: Assessment Workspace (MCQ + Code Lab, Manual Assignment, AI Tutor) */}
          <div className="space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-xl border border-border bg-muted/40 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAssessmentTab("quiz")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg transition-all ${
                  assessmentTab === "quiz"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Award className="size-4 text-primary" />
                <span>MCQ + Code Lab</span>
              </button>

              <button
                type="button"
                onClick={() => setAssessmentTab("code")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg transition-all ${
                  assessmentTab === "code"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Code2 className="size-4 text-primary" />
                <span>Assignment</span>
              </button>

              <button
                type="button"
                onClick={() => setAssessmentTab("tutor")}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg transition-all ${
                  assessmentTab === "tutor"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Sparkles className="size-4 text-ai-purple" />
                <span>AI Tutor</span>
              </button>
            </div>

            {assessmentTab === "quiz" ? (
              <LessonQuizCard
                courseId={course.id}
                lessonId={lesson.id}
                lessonTitle={lesson.title}
                onQuizCompleted={handleAssessmentPassed}
              />
            ) : assessmentTab === "code" ? (
              <LessonSubmissionCard
                courseId={course.id}
                lessonId={lesson.id}
                lessonTitle={lesson.title}
              />
            ) : (
              <LessonAiTutorCard
                key={`${course.id}-${lesson.id}`}
                courseId={course.id}
                lessonId={lesson.id}
                lessonTitle={lesson.title}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

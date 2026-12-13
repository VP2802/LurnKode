import { Suspense } from "react";
import { notFound } from "next/navigation";
import { fetchCourseById } from "@/data/courses";
import { mockDb } from "@/lib/db/mock-db";
import { CURRENT_USER } from "@/lib/db/mock-data";
import { Course, CourseWithHierarchy } from "@/lib/db/schema";
import { QuizManagerView } from "./quiz-manager-view";

interface PageProps {
  params: Promise<{
    courseId: string;
  }>;
}

async function CourseQuizzesContent({ params }: PageProps) {
  const { courseId } = await params;

  const liveCourse = await fetchCourseById(courseId);
  if (liveCourse) {
    const createdAt = liveCourse.createdAt || new Date().toISOString();
    const course: Course = {
      id: liveCourse.id,
      instructor_id: liveCourse.id,
      title: liveCourse.title,
      description: liveCourse.description || null,
      status: "published",
      category: liveCourse.category,
      created_at: createdAt,
    };

    const hierarchy: CourseWithHierarchy = {
      ...course,
      instructor: {
        id: "instructor",
        name: liveCourse.instructor || "Instructor",
        email: "instructor@lurnkode.edu",
        role: "instructor",
        created_at: createdAt,
      },
      chapters: liveCourse.chapters.map((ch) => ({
        id: ch.id,
        course_id: liveCourse.id,
        title: ch.title,
        order_index: ch.chapterNumber,
        created_at: createdAt,
        is_locked: Boolean(ch.isLocked),
        lessons: ch.lessons.map((l) => ({
          id: l.id,
          chapter_id: ch.id,
          title: l.title,
          order_index: l.lessonNumber,
          created_at: createdAt,
          materials: [],
          is_completed: l.status === "completed",
          is_locked: l.status === "locked",
          is_active: l.status === "in_progress",
        })),
      })),
      overall_progress: 0,
    };

    return <QuizManagerView course={course} hierarchy={hierarchy} />;
  }

  const fallbackCourse = mockDb.getCourseById(courseId);
  if (!fallbackCourse) {
    notFound();
  }

  const hierarchy = mockDb.getCourseHierarchy(fallbackCourse.id, CURRENT_USER.id) || {
    ...fallbackCourse,
    instructor: {
      id: fallbackCourse.instructor_id,
      name: "Instructor",
      email: "instructor@lurnkode.edu",
      role: "instructor",
      created_at: fallbackCourse.created_at,
    },
    chapters: [],
    overall_progress: 0,
  };

  return <QuizManagerView course={fallbackCourse} hierarchy={hierarchy} />;
}

export default function CourseQuizzesPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-muted-foreground">
          Loading quiz management workspace...
        </div>
      }
    >
      <CourseQuizzesContent params={params} />
    </Suspense>
  );
}

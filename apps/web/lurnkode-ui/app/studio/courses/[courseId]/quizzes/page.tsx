import { Suspense } from "react";
import { notFound } from "next/navigation";
import { fetchCourseById } from "@/data/courses";
import { QuizManagerView } from "./quiz-manager-view";

interface PageProps {
  params: Promise<{
    courseId: string;
  }>;
}

async function CourseQuizzesContent({ params }: PageProps) {
  const { courseId } = await params;

  const courseDetail = await fetchCourseById(courseId);
  if (!courseDetail) {
    notFound();
  }

  return <QuizManagerView course={courseDetail} />;
}

export default function CourseQuizzesPage({ params }: PageProps) {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-muted-foreground">
          Loading assessment management workspace...
        </div>
      }
    >
      <CourseQuizzesContent params={params} />
    </Suspense>
  );
}

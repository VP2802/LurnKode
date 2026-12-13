import { asc } from 'drizzle-orm';
import { db } from '../../../db';
import { courses, chapters, lessons, enrollments } from '../../../db/schema';

export const StatsService = {
  async getLearningStats() {
    const [allCourses, allChapters, allLessons, allEnrollments] = await Promise.all([
      db.select({ id: courses.id, title: courses.title, status: courses.status }).from(courses),
      db
        .select({ id: chapters.id, courseId: chapters.courseId, orderIndex: chapters.orderIndex })
        .from(chapters)
        .orderBy(asc(chapters.orderIndex)),
      db
        .select({ id: lessons.id, chapterId: lessons.chapterId, orderIndex: lessons.orderIndex })
        .from(lessons)
        .orderBy(asc(lessons.orderIndex)),
      db
        .select({
          courseId: enrollments.courseId,
          lastAccessedLessonId: enrollments.lastAccessedLessonId,
        })
        .from(enrollments),
    ]);

    // Gom danh sách lessonId theo đúng thứ tự của từng khóa học
    const lessonsByChapter = new Map<string, string[]>();
    for (const l of allLessons) {
      const arr = lessonsByChapter.get(l.chapterId) ?? [];
      arr.push(l.id);
      lessonsByChapter.set(l.chapterId, arr);
    }

    const lastLessonByCourse = new Map<string, string | null>();
    for (const c of allCourses) {
      lastLessonByCourse.set(c.id, null);
    }
    for (const ch of allChapters) {
      const chLessons = lessonsByChapter.get(ch.id) ?? [];
      const lastLesson = chLessons.at(-1);
      if (lastLesson) {
        lastLessonByCourse.set(ch.courseId, lastLesson);
      }
    }

    // Thống kê tổng và theo từng khóa học
    const statsPerCourse = new Map<string, { enrollments: number; completed: number }>();
    let completedEnrollments = 0;

    for (const e of allEnrollments) {
      const entry = statsPerCourse.get(e.courseId) ?? { enrollments: 0, completed: 0 };
      entry.enrollments += 1;

      const lastLessonId = lastLessonByCourse.get(e.courseId);
      if (lastLessonId && e.lastAccessedLessonId === lastLessonId) {
        entry.completed += 1;
        completedEnrollments += 1;
      }
      statsPerCourse.set(e.courseId, entry);
    }

    const totalEnrollments = allEnrollments.length;
    const completionRate =
      totalEnrollments === 0
        ? 0
        : Math.round((completedEnrollments / totalEnrollments) * 10000) / 100;

    const courseBreakdown = allCourses
      .map((c) => {
        const s = statsPerCourse.get(c.id) ?? { enrollments: 0, completed: 0 };
        return {
          courseId: c.id,
          title: c.title,
          status: c.status,
          enrollmentCount: s.enrollments,
          completedCount: s.completed,
          completionRate:
            s.enrollments === 0 ? 0 : Math.round((s.completed / s.enrollments) * 10000) / 100,
        };
      })
      .sort((a, b) => b.enrollmentCount - a.enrollmentCount);

    return {
      totalCourses: allCourses.length,
      publishedCourses: allCourses.filter((c) => c.status === 'published').length,
      draftCourses: allCourses.filter((c) => c.status === 'draft').length,
      totalEnrollments,
      completedEnrollments,
      completionRate,
      courses: courseBreakdown,
    };
  },
};
import { Course, CourseDetail } from "@/types/course";
import {
  ApiMeta,
  coursesApi,
  enrollmentsApi,
  adaptBackendCourse,
  adaptBackendCourseDetail,
} from "@/lib/api";

export interface FetchCoursesQuery {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  instructorId?: string;
  status?: string;
  includeEnrollments?: boolean;
}

export interface PaginatedCoursesResult {
  courses: Course[];
  meta: ApiMeta;
}

/**
 * Lấy danh sách khóa học có phân trang thật từ Backend M2 kèm metadata phân trang
 */
export async function fetchCoursesPaginated(
  query?: FetchCoursesQuery
): Promise<PaginatedCoursesResult> {
  const page = query?.page ?? 1;
  const limit = query?.limit ?? 20;
  const shouldFetchEnrollments = query?.includeEnrollments ?? true;

  const [courseResult, myEnrollments] = await Promise.all([
    coursesApi.listPublished({ ...query, page, limit }),
    shouldFetchEnrollments
      ? enrollmentsApi.getMyEnrollments().catch(() => [])
      : Promise.resolve([]),
  ]);

  const backendCourses = courseResult.data ?? [];
  const courses = backendCourses.map((bCourse) => {
    const enrollment = myEnrollments.find((e) => e.courseId === bCourse.id);
    return adaptBackendCourse(bCourse, enrollment);
  });

  const meta: ApiMeta = courseResult.meta ?? {
    page,
    limit,
    totalItems: courses.length,
    totalPages: Math.max(1, Math.ceil(courses.length / limit)),
  };

  return { courses, meta };
}

/**
 * Lấy danh sách khóa học bất đồng bộ từ Backend M2 qua API (tối đa 100 bản ghi mặc định)
 */
export async function fetchCourses(query?: FetchCoursesQuery): Promise<Course[]> {
  const { courses } = await fetchCoursesPaginated({
    page: 1,
    limit: 100,
    ...query,
  });
  return courses;
}

/**
 * Lấy chi tiết khóa học kèm chapters & lessons từ Backend M2 qua API
 */
export async function fetchCourseById(
  identifier: string
): Promise<CourseDetail | undefined> {
  const [detail, myEnrollments] = await Promise.all([
    coursesApi.getById(identifier),
    enrollmentsApi.getMyEnrollments().catch(() => []),
  ]);

  const enrollment = myEnrollments.find((e) => e.courseId === detail.id);
  return adaptBackendCourseDetail(detail, enrollment, myEnrollments);
}

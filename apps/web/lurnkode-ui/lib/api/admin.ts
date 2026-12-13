import { apiClient } from "./client";

export interface BackendAdminCourseStats {
  courseId: string;
  title: string;
  status: string;
  enrollmentCount: number;
  completedCount: number;
  completionRate: number;
}

export interface BackendAdminLearningStats {
  totalCourses: number;
  publishedCourses: number;
  draftCourses: number;
  totalEnrollments: number;
  completedEnrollments: number;
  completionRate: number;
  courses: BackendAdminCourseStats[];
}

export const adminApi = {
  /**
   * Lấy thống kê học tập toàn hệ thống (Role: Admin)
   */
  async getLearningStats(): Promise<BackendAdminLearningStats> {
    return apiClient<BackendAdminLearningStats>("/api/v1/admin/stats/learning");
  },
};

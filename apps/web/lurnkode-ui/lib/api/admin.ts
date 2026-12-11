import { apiClient } from "./client";

export interface BackendAdminLearningStats {
  totalCourses?: number;
  publishedCourses?: number;
  draftCourses?: number;
  totalEnrollments?: number;
  activeEnrollments?: number;
  completedEnrollments?: number;
  completionRate?: number;
  averageProgress?: number;
  totalCategories?: number;
  pendingReports?: number;
}

export const adminApi = {
  /**
   * Lấy thống kê học tập toàn hệ thống (Role: Admin)
   */
  async getLearningStats(): Promise<BackendAdminLearningStats> {
    return apiClient<BackendAdminLearningStats>("/api/v1/admin/learning-stats");
  },
};

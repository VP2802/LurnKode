import { apiClient, apiClientWithMeta } from "./client";
import {
  ApiMeta,
  BackendModerationReport,
  CreateModerationReportPayload,
  ReportStatus,
  ReportTargetType,
  UpdateModerationReportPayload,
} from "./types";

export const reportsApi = {
  /**
   * Gửi báo cáo nội dung vi phạm cho khóa học, bài học hoặc thảo luận
   */
  async create(
    payload: CreateModerationReportPayload
  ): Promise<BackendModerationReport> {
    return apiClient<BackendModerationReport>("/api/v1/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * Lấy danh sách báo cáo vi phạm (Role: Admin)
   */
  async list(query?: {
    page?: number;
    limit?: number;
    status?: ReportStatus;
    targetType?: ReportTargetType;
  }): Promise<{ data: BackendModerationReport[]; meta?: ApiMeta }> {
    return apiClientWithMeta<BackendModerationReport[]>("/api/v1/admin/reports", {
      query,
    });
  },

  /**
   * Cập nhật trạng thái xử lý báo cáo vi phạm (Role: Admin)
   */
  async updateStatus(
    reportId: string,
    payload: UpdateModerationReportPayload
  ): Promise<BackendModerationReport> {
    return apiClient<BackendModerationReport>(`/api/v1/admin/reports/${reportId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

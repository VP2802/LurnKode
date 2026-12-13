import { apiClient } from "./client";
import { BackendNotification } from "./types";

export const notificationsApi = {
  /**
   * Lấy danh sách thông báo của người dùng hiện tại
   */
  async list(): Promise<BackendNotification[]> {
    return apiClient<BackendNotification[]>("/api/v1/notifications");
  },

  /**
   * Đánh dấu 1 thông báo là đã đọc
   */
  async markAsRead(id: string): Promise<BackendNotification> {
    return apiClient<BackendNotification>(`/api/v1/notifications/${id}/read`, {
      method: "PATCH",
    });
  },

  /**
   * Đánh dấu nhiều thông báo là đã đọc
   */
  async markAllAsRead(ids: string[]): Promise<void> {
    await Promise.allSettled(ids.map((id) => this.markAsRead(id)));
  },
};


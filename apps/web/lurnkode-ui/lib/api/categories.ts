import { apiClient } from "./client";
import { BackendCategory } from "./types";

export const categoriesApi = {
  /**
   * Lấy danh sách toàn bộ danh mục khóa học (public)
   */
  async list(): Promise<BackendCategory[]> {
    return apiClient<BackendCategory[]>("/api/v1/categories");
  },

  /**
   * Tạo danh mục khóa học mới (Role: Admin)
   */
  async create(name: string): Promise<BackendCategory> {
    return apiClient<BackendCategory>("/api/v1/categories", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
  },

  /**
   * Đổi tên danh mục khóa học (Role: Admin)
   */
  async rename(categoryId: string, name: string): Promise<BackendCategory> {
    return apiClient<BackendCategory>(`/api/v1/categories/${categoryId}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
  },

  /**
   * Xóa danh mục khóa học (Role: Admin; giữ nguyên khóa học với categoryId = null)
   */
  async delete(categoryId: string): Promise<void> {
    return apiClient<void>(`/api/v1/categories/${categoryId}`, {
      method: "DELETE",
    });
  },
};

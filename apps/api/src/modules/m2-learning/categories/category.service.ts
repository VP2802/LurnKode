import { db } from '../../../db';
import { categories } from '../../../db/schema';
import { eq, asc } from 'drizzle-orm';
import { Errors } from '../../../utils/errors';

// Cắt khoảng trắng đầu cuối; tên chỉ gồm khoảng trắng bị từ chối.
// (minLength: 1 ở schema không chặn được chuỗi "   ")
function cleanName(name: string) {
  const cleaned = name.trim();
  if (!cleaned) {
    throw Errors.BadRequest('EMPTY_CATEGORY_NAME', 'Category name must not be blank.');
  }
  return cleaned;
}

// Mã lỗi Postgres 23505 (vi phạm unique) -> 409. Lỗi khác ném lại nguyên vẹn.
function rethrowDuplicate(err: any): never {
  const code = err.code ?? err.cause?.code;
  if (code === '23505') {
    throw Errors.Conflict('CATEGORY_NAME_EXISTS', 'A category with this name already exists.');
  }
  throw err;
}

export const CategoryService = {
  // GET /api/v1/categories (công khai)
  async list() {
    return db.select().from(categories).orderBy(asc(categories.name));
  },

  // POST /api/v1/categories (Admin)
  async create(data: { name: string }) {
    const name = cleanName(data.name);
    try {
      const [category] = await db.insert(categories).values({ name }).returning();
      return category;
    } catch (err: any) {
      rethrowDuplicate(err);
    }
  },

  // PATCH /api/v1/categories/:id (Admin)
  async rename(id: string, data: { name: string }) {
    const name = cleanName(data.name);
    const [existing] = await db.select().from(categories).where(eq(categories.id, id));
    if (!existing) throw Errors.NotFound('Category');
    try {
      const [updated] = await db
        .update(categories)
        .set({ name })
        .where(eq(categories.id, id))
        .returning();
      return updated;
    } catch (err: any) {
      rethrowDuplicate(err);
    }
  },

  // DELETE /api/v1/categories/:id (Admin)
  // Các khóa học thuộc danh mục này vẫn còn, categoryId của chúng về null (ON DELETE SET NULL)
  async remove(id: string) {
    const [existing] = await db.select().from(categories).where(eq(categories.id, id));
    if (!existing) throw Errors.NotFound('Category');
    await db.delete(categories).where(eq(categories.id, id));
  },
};

import { t } from 'elysia';

// Tham số :id trên URL (/categories/:id)
export const CategoryParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

// Body khi tạo hoặc đổi tên danh mục
export const CategoryBodySchema = t.Object({
  name: t.String({ minLength: 1, maxLength: 100 }),
});

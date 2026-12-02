import { Elysia } from 'elysia';
import { authPlugin, requireRoles } from '../../../middlewares/auth.middleware';
import { ok } from '../../../utils/response';
import { CategoryService } from './category.service';
import { CategoryBodySchema, CategoryParamSchema } from './category.schema';

export const categoryRoutes = new Elysia({ prefix: '/api/v1' })
  .use(authPlugin)

  // 1. GET /api/v1/categories (công khai)
  .get('/categories', async () => {
    const items = await CategoryService.list();
    return ok(items);
  })

  // 2. POST /api/v1/categories (Admin, 201)
  .post(
    '/categories',
    async ({ user, body, set }) => {
      requireRoles(user, ['Admin']);
      const category = await CategoryService.create(body);
      set.status = 201;
      return ok(category);
    },
    { body: CategoryBodySchema }
  )

  // 3. PATCH /api/v1/categories/:id (Admin)
  .patch(
    '/categories/:id',
    async ({ params, user, body }) => {
      requireRoles(user, ['Admin']);
      const category = await CategoryService.rename(params.id, body);
      return ok(category);
    },
    { params: CategoryParamSchema, body: CategoryBodySchema }
  )

  // 4. DELETE /api/v1/categories/:id (Admin, 204)
  .delete(
    '/categories/:id',
    async ({ params, user, set }) => {
      requireRoles(user, ['Admin']);
      await CategoryService.remove(params.id);
      set.status = 204;
    },
    { params: CategoryParamSchema }
  );

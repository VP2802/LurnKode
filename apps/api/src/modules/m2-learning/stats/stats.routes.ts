import { Elysia } from 'elysia';
import { authPlugin, requireRoles } from '../../../middlewares/auth.middleware';
import { ok } from '../../../utils/response';
import { StatsService } from './stats.service';

export const statsRoutes = new Elysia({ prefix: '/api/v1' })
  .use(authPlugin)
  .get('/admin/stats/learning', async ({ user }) => {
    requireRoles(user, ['Admin']);
    const data = await StatsService.getLearningStats();
    return ok(data);
  });
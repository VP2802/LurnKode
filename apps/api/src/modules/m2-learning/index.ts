import { Elysia } from 'elysia';
import { ok } from '../../utils/response';
import { courseRoutes } from './courses/course.routes';
import { categoryRoutes } from './categories/category.routes';
import { enrollmentRoutes } from './enrollments/enrollment.routes';
import { interactionRoutes } from './interactions/interaction.routes';
import { internalRoutes } from './internal/internal.routes';
import { statsRoutes } from './stats/stats.routes';
import { reportRoutes } from './reports/report.routes';

export const m2LearningModule = new Elysia({ name: 'm2-learning-module' })
  .get('/api/v1/m2/status', () => ok({ module: 'M2 Learning Management', ready: true }))
  .use(courseRoutes)
  .use(categoryRoutes)
  .use(enrollmentRoutes)
  .use(interactionRoutes)
  .use(internalRoutes)
  .use(statsRoutes)
  .use(reportRoutes);
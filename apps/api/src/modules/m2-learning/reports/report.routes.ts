import { Elysia } from 'elysia';
import { authPlugin, requireRoles } from '../../../middlewares/auth.middleware';
import { ok, paginated } from '../../../utils/response';
import {
  CreateReportBodySchema,
  ListReportsQuerySchema,
  ReportParamSchema,
  ResolveReportBodySchema,
} from './report.schema';
import { ReportService } from './report.service';

export const reportRoutes = new Elysia({ prefix: '/api/v1' })
  .use(authPlugin)

  .post(
    '/reports',
    async ({ user, body, set }) => {
      const authUser = requireRoles(user, ['Learner', 'Instructor', 'Admin']);
      const report = await ReportService.createReport(authUser, body);
      set.status = 201;
      return ok(report);
    },
    { body: CreateReportBodySchema }
  )

  .get(
    '/admin/reports',
    async ({ user, query }) => {
      requireRoles(user, ['Admin']);
      const result = await ReportService.listReports(query.page, query.limit, query.status);
      return paginated(result.items, result.page, result.limit, result.total);
    },
    { query: ListReportsQuerySchema }
  )

  .patch(
    '/admin/reports/:id',
    async ({ user, params, body }) => {
      const admin = requireRoles(user, ['Admin']);
      const updated = await ReportService.updateReportStatus(params.id, admin, body);
      return ok(updated);
    },
    { params: ReportParamSchema, body: ResolveReportBodySchema }
  );
import { count, desc, eq } from 'drizzle-orm';
import { db } from '../../../db';
import { contentReports, courses, discussions, lessons, users } from '../../../db/schema';
import type { AuthUser } from '../../../middlewares/auth.middleware';
import { Errors } from '../../../utils/errors';

type ReportTargetType = 'course' | 'lesson' | 'discussion';
type ReportStatus = 'pending' | 'resolved' | 'dismissed';

export const ReportService = {
  async assertTargetExists(targetType: ReportTargetType, targetId: string) {
    if (targetType === 'course') {
      const [row] = await db.select({ id: courses.id }).from(courses).where(eq(courses.id, targetId));
      if (!row) throw Errors.NotFound('Course');
      return;
    }
    if (targetType === 'lesson') {
      const [row] = await db.select({ id: lessons.id }).from(lessons).where(eq(lessons.id, targetId));
      if (!row) throw Errors.NotFound('Lesson');
      return;
    }
    const [row] = await db.select({ id: discussions.id }).from(discussions).where(eq(discussions.id, targetId));
    if (!row) throw Errors.NotFound('Discussion');
  },

  async createReport(
    user: AuthUser,
    data: { targetType: ReportTargetType; targetId: string; reason: string }
  ) {
    const cleanedReason = data.reason.trim();
    if (!cleanedReason) {
      throw Errors.BadRequest('EMPTY_REPORT_REASON', 'Report reason cannot be empty.');
    }

    await this.assertTargetExists(data.targetType, data.targetId);

    const [created] = await db
      .insert(contentReports)
      .values({
        reporterId: user.id,
        targetType: data.targetType,
        targetId: data.targetId,
        reason: cleanedReason,
      })
      .returning();

    return created;
  },

  async listReports(page = 1, limit = 20, status?: ReportStatus) {
    const where = status ? eq(contentReports.status, status) : undefined;
    const countQuery = db.select({ total: count() }).from(contentReports);
    const [row] = where ? await countQuery.where(where) : await countQuery;
    const total = Number(row?.total ?? 0);

    const baseQuery = db
      .select({
        id: contentReports.id,
        reporterId: contentReports.reporterId,
        reporterName: users.fullName,
        targetType: contentReports.targetType,
        targetId: contentReports.targetId,
        reason: contentReports.reason,
        status: contentReports.status,
        resolutionNote: contentReports.resolutionNote,
        resolvedBy: contentReports.resolvedBy,
        createdAt: contentReports.createdAt,
        updatedAt: contentReports.updatedAt,
      })
      .from(contentReports)
      .leftJoin(users, eq(contentReports.reporterId, users.id));

    const items = where
      ? await baseQuery.where(where).orderBy(desc(contentReports.createdAt)).limit(limit).offset((page - 1) * limit)
      : await baseQuery.orderBy(desc(contentReports.createdAt)).limit(limit).offset((page - 1) * limit);

    return { items, total, page, limit };
  },

  async updateReportStatus(
    reportId: string,
    admin: AuthUser,
    data: { status: ReportStatus; resolutionNote?: string }
  ) {
    const [updated] = await db
      .update(contentReports)
      .set({
        status: data.status,
        resolutionNote: data.resolutionNote,
        resolvedBy: data.status === 'pending' ? null : admin.id,
        updatedAt: new Date(),
      })
      .where(eq(contentReports.id, reportId))
      .returning();

    if (!updated) throw Errors.NotFound('Report');
    return updated;
  },
};
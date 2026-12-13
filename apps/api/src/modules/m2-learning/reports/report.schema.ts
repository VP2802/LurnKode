import { t } from 'elysia';

export const ReportParamSchema = t.Object({
  id: t.String({ format: 'uuid' }),
});

export const CreateReportBodySchema = t.Object({
  targetType: t.Union([t.Literal('course'), t.Literal('lesson'), t.Literal('discussion')]),
  targetId: t.String({ format: 'uuid' }),
  reason: t.String({ minLength: 1, maxLength: 2000 }),
});

export const ListReportsQuerySchema = t.Object({
  page: t.Optional(t.Numeric({ default: 1, minimum: 1 })),
  limit: t.Optional(t.Numeric({ default: 20, minimum: 1, maximum: 100 })),
  status: t.Optional(
    t.Union([t.Literal('pending'), t.Literal('resolved'), t.Literal('dismissed')])
  ),
});

export const ResolveReportBodySchema = t.Object({
  status: t.Union([t.Literal('pending'), t.Literal('resolved'), t.Literal('dismissed')]),
  resolutionNote: t.Optional(t.String({ maxLength: 2000 })),
});
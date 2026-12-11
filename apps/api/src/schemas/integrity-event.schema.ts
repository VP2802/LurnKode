import { t } from "elysia";

export const INTEGRITY_SOURCE_SERVICES = ["m6-judge", "m3-assessment", "m1-api"] as const;
export type IntegritySourceService = (typeof INTEGRITY_SOURCE_SERVICES)[number];

export const INTEGRITY_SEVERITIES = ["info", "warning", "high", "critical"] as const;
export type IntegritySeverity = (typeof INTEGRITY_SEVERITIES)[number];

export const INTEGRITY_EVENT_TYPES = [
  "judge.submission.accepted",
  "judge.execution.timeout",
  "judge.execution.memory_limit",
  "judge.sandbox.cleanup_failed",
  "judge.sandbox.policy_mismatch",
  "judge.worker.crashed",
  "judge.job.retry_exhausted",
  "judge.result_callback.failed",
] as const;
export type IntegrityEventType = (typeof INTEGRITY_EVENT_TYPES)[number];

export const integrityEventBodySchema = t.Object({
  schemaVersion: t.Literal("1.0"),
  eventId: t.String({ format: "uuid" }),
  sourceService: t.Union(INTEGRITY_SOURCE_SERVICES.map((v) => t.Literal(v))),
  eventType: t.Union(INTEGRITY_EVENT_TYPES.map((v) => t.Literal(v))),
  occurredAt: t.String({ minLength: 10, maxLength: 64 }),
  severity: t.Union(INTEGRITY_SEVERITIES.map((v) => t.Literal(v))),
  judgeSubmissionId: t.Optional(t.String({ format: "uuid" })),
  clientSubmissionId: t.Optional(t.String({ format: "uuid" })),
  attemptId: t.Optional(t.String({ format: "uuid" })),
  traceId: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
  metadata: t.Optional(
    t.Record(
      t.String({ minLength: 1, maxLength: 64 }),
      t.Union([t.String({ maxLength: 512 }), t.Number(), t.Boolean(), t.Null()]),
    ),
  ),
}, { additionalProperties: false });

export const listIntegrityEventsQuerySchema = t.Object({
  page: t.Optional(t.Integer({ minimum: 1 })),
  limit: t.Optional(t.Integer({ minimum: 1 })),
  severity: t.Optional(t.Union(INTEGRITY_SEVERITIES.map((v) => t.Literal(v)))),
  eventType: t.Optional(t.Union(INTEGRITY_EVENT_TYPES.map((v) => t.Literal(v)))),
  sourceService: t.Optional(t.Union(INTEGRITY_SOURCE_SERVICES.map((v) => t.Literal(v)))),
  attemptId: t.Optional(t.String({ format: "uuid" })),
  traceId: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
}, { additionalProperties: false });

export type IntegrityEventInput = typeof integrityEventBodySchema.static;
export type ListIntegrityEventsQuery = typeof listIntegrityEventsQuerySchema.static;

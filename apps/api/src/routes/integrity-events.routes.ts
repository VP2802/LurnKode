import { Elysia } from "elysia";
import { requireAuthenticated } from "../middlewares/authentication";
import { requireGlobalRole } from "../middlewares/authorization";
import { verifyInternalServiceKey } from "../middlewares/internal.middleware";
import {
  integrityEventBodySchema,
  listIntegrityEventsQuerySchema,
  type IntegrityEventInput,
  type ListIntegrityEventsQuery,
} from "../schemas/integrity-event.schema";
import {
  defaultIntegrityEventStore,
  ingestIntegrityEvent,
  listIntegrityEvents,
  type IntegrityEventStore,
} from "../services/integrity-event.service";
import type { TokenService } from "../services/token.service";
import { UserRole } from "../types";
import { parsePagination } from "../utils/pagination";
import { paginatedResponse, successResponse } from "../utils/response";

interface InternalIntegrityContext {
  body: IntegrityEventInput;
  request: Request;
  set: { status?: number };
}

interface AdminIntegrityContext {
  query: ListIntegrityEventsQuery;
  request: Request;
  tokenService: TokenService;
}

/**
 * M1-06 Integrity & Operational Events endpoints:
 * - POST /internal/v1/integrity-events     (machine-to-machine via X-Internal-Service-Key)
 * - GET  /api/v1/admin/integrity-events    (Admin review via M1 RS256 Bearer JWT)
 */
export function createIntegrityEventsRoutes(store: IntegrityEventStore = defaultIntegrityEventStore) {
  return new Elysia({ name: "integrity-events-routes" })
    .post("/internal/v1/integrity-events", (rawContext) => {
      const context = rawContext as unknown as InternalIntegrityContext;
      verifyInternalServiceKey(context.request.headers);
      const result = ingestIntegrityEvent(context.body, store);
      context.set.status = result.duplicate ? 200 : 202;
      return successResponse(result);
    }, { body: integrityEventBodySchema })
    .get("/api/v1/admin/integrity-events", async (rawContext) => {
      const context = rawContext as unknown as AdminIntegrityContext;
      const principal = requireGlobalRole(
        await requireAuthenticated(context.request.headers, context.tokenService),
        [UserRole.Admin],
      );
      void principal;
      const { page, limit, ...filters } = context.query;
      const pagination = parsePagination({ page, limit });
      const result = listIntegrityEvents(filters, pagination, store);
      return paginatedResponse(result.events, pagination.page, pagination.limit, result.totalItems);
    }, { query: listIntegrityEventsQuerySchema });
}

export const integrityEventsRoutes = createIntegrityEventsRoutes();

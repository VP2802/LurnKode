import type {
  IntegrityEventInput,
  IntegrityEventType,
  IntegritySeverity,
  IntegritySourceService,
} from "../schemas/integrity-event.schema";
import { HttpError } from "../utils/http-error";
import { logger } from "../utils/logger";
import type { PaginationParams } from "../utils/pagination";
import { toOffset } from "../utils/pagination";

const FORBIDDEN_METADATA_KEY_PATTERN = /password|secret|token|cookie|source_?code|stdin|expected_?output|authorization/i;
const MAX_STORED_EVENTS = 5000;

export interface StoredIntegrityEvent extends IntegrityEventInput {
  receivedAt: string;
}

export interface IntegrityEventFilters {
  severity?: IntegritySeverity;
  eventType?: IntegrityEventType;
  sourceService?: IntegritySourceService;
  attemptId?: string;
  traceId?: string;
}

export interface IntegrityEventStore {
  has(eventId: string): boolean;
  save(event: StoredIntegrityEvent): void;
  list(filters: IntegrityEventFilters, pagination: PaginationParams): { events: StoredIntegrityEvent[]; totalItems: number };
  clear(): void;
}

export function createInMemoryIntegrityEventStore(maxSize = MAX_STORED_EVENTS): IntegrityEventStore {
  const byId = new Map<string, StoredIntegrityEvent>();
  const ordered: StoredIntegrityEvent[] = [];

  return {
    has(eventId: string) {
      return byId.has(eventId);
    },
    save(event: StoredIntegrityEvent) {
      if (byId.has(event.eventId)) return;
      byId.set(event.eventId, event);
      ordered.unshift(event);
      if (ordered.length > maxSize) {
        const evicted = ordered.pop();
        if (evicted) byId.delete(evicted.eventId);
      }
    },
    list(filters: IntegrityEventFilters, pagination: PaginationParams) {
      const matched = ordered.filter((item) => {
        if (filters.severity && item.severity !== filters.severity) return false;
        if (filters.eventType && item.eventType !== filters.eventType) return false;
        if (filters.sourceService && item.sourceService !== filters.sourceService) return false;
        if (filters.attemptId && item.attemptId !== filters.attemptId) return false;
        if (filters.traceId && item.traceId !== filters.traceId) return false;
        return true;
      });
      const offset = toOffset(pagination.page, pagination.limit);
      return {
        events: matched.slice(offset, offset + pagination.limit),
        totalItems: matched.length,
      };
    },
    clear() {
      byId.clear();
      ordered.length = 0;
    },
  };
}

export const defaultIntegrityEventStore = createInMemoryIntegrityEventStore();

function assertSafeMetadata(metadata: IntegrityEventInput["metadata"]): void {
  if (!metadata) return;
  const entries = Object.entries(metadata);
  if (entries.length > 20) {
    throw new HttpError(422, "VALIDATION_ERROR", "Integrity event metadata may contain at most 20 keys");
  }
  for (const [key] of entries) {
    if (FORBIDDEN_METADATA_KEY_PATTERN.test(key)) {
      throw new HttpError(422, "VALIDATION_ERROR", `Metadata key "${key}" is not allowed in integrity events`);
    }
  }
}

export function ingestIntegrityEvent(
  input: IntegrityEventInput,
  store: IntegrityEventStore = defaultIntegrityEventStore,
): { accepted: true; duplicate: boolean; eventId: string; receivedAt: string } {
  if (Number.isNaN(Date.parse(input.occurredAt))) {
    throw new HttpError(422, "VALIDATION_ERROR", "occurredAt must be a valid ISO-8601 timestamp");
  }
  assertSafeMetadata(input.metadata);

  if (store.has(input.eventId)) {
    return {
      accepted: true,
      duplicate: true,
      eventId: input.eventId,
      receivedAt: new Date().toISOString(),
    };
  }

  const receivedAt = new Date().toISOString();
  const record: StoredIntegrityEvent = { ...input, receivedAt };
  store.save(record);

  const logMeta = {
    eventId: record.eventId,
    sourceService: record.sourceService,
    eventType: record.eventType,
    severity: record.severity,
    traceId: record.traceId,
  };
  if (record.severity === "high" || record.severity === "critical") {
    logger.warn("Integrity event ingested", logMeta);
  } else {
    logger.info("Integrity event ingested", logMeta);
  }

  return {
    accepted: true,
    duplicate: false,
    eventId: record.eventId,
    receivedAt,
  };
}

export function listIntegrityEvents(
  filters: IntegrityEventFilters,
  pagination: PaginationParams,
  store: IntegrityEventStore = defaultIntegrityEventStore,
): { events: StoredIntegrityEvent[]; totalItems: number } {
  return store.list(filters, pagination);
}

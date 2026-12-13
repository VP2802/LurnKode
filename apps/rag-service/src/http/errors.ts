import {
  AccessDenied,
  InvalidInput,
  InvalidOutput,
  MissingResource,
  SourceVersionConflict,
  Unauthenticated,
  ProviderFailure,
  RequestCancelled,
} from "../domain/errors.ts";

type HttpFailure = {
  status: number;
  code: string;
  message: string;
  retryAfterMs?: number;
};

export function toHttpFailure(
  error: unknown,
  frameworkCode: string | number,
): HttpFailure {
  if (error instanceof RequestCancelled)
    return {
      status: 499,
      code: "REQUEST_CANCELLED",
      message: "Request cancelled",
    };
  if (error instanceof ProviderFailure) {
    const status =
      error.kind === "rate_limited"
        ? 429
        : error.kind === "timeout"
          ? 504
          : error.kind === "unavailable" || error.kind === "network"
            ? 503
            : 502;
    return {
      status,
      code: `MODEL_${error.kind.toUpperCase()}`,
      message: error.message,
      retryAfterMs: error.retryAfterMs,
    };
  }
  if (error instanceof Unauthenticated) {
    return {
      status: 401,
      code: "UNAUTHORIZED",
      message: "Authentication required",
    };
  }
  if (error instanceof AccessDenied) {
    return { status: 403, code: "FORBIDDEN", message: "Access denied" };
  }
  if (error instanceof MissingResource) {
    return {
      status: 404,
      code: "RESOURCE_NOT_FOUND",
      message: "Resource not found",
    };
  }
  if (error instanceof SourceVersionConflict) {
    return {
      status: 409,
      code: "SOURCE_VERSION_CONFLICT",
      message: "Source changed; retry indexing",
    };
  }
  if (error instanceof InvalidInput || frameworkCode === "PARSE") {
    return { status: 400, code: "INVALID_INPUT", message: "Invalid request" };
  }
  if (frameworkCode === "VALIDATION") {
    return {
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Invalid request schema",
    };
  }
  if (frameworkCode === "NOT_FOUND") {
    return {
      status: 404,
      code: "RESOURCE_NOT_FOUND",
      message: "Route not found",
    };
  }
  return {
    status: 502,
    code:
      error instanceof InvalidOutput
        ? "INVALID_UPSTREAM_OUTPUT"
        : "UPSTREAM_FAILURE",
    message: "RAG dependency unavailable or returned invalid output",
  };
}

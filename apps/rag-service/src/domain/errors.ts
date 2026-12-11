export class NotImplemented extends Error {
  constructor(feature: string) {
    super(`NotImplemented: ${feature}`);
    this.name = "NotImplemented";
  }
}

export class AccessDenied extends Error {
  constructor() {
    super("Access denied");
  }
}
export class MissingResource extends Error {
  constructor() {
    super("Resource not found");
  }
}
export class InvalidInput extends Error {
  constructor(message = "Invalid input") {
    super(message);
  }
}
export class Unauthenticated extends Error {
  constructor() {
    super("Authentication required");
  }
}
export class InvalidOutput extends Error {
  constructor(message = "Invalid output") {
    super(message);
  }
}
export class SourceVersionConflict extends Error {
  constructor() {
    super("Source changed during indexing; fetch authoritative source again");
    this.name = "SourceVersionConflict";
  }
}

export class ParserNotImplemented extends NotImplemented {
  constructor(format: string) {
    super(`parser ${format}`);
  }
}

export class RequestCancelled extends Error {
  constructor() {
    super("Request cancelled");
    this.name = "RequestCancelled";
  }
}
export type ProviderFailureKind =
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "access_denied"
  | "invalid_request"
  | "network";
export class ProviderFailure extends Error {
  constructor(
    public readonly kind: ProviderFailureKind,
    public readonly attempts: number,
    public readonly retryAfterMs?: number,
  ) {
    super(`Model provider ${kind.replaceAll("_", " ")}`);
    this.name = "ProviderFailure";
  }
}

import { randomUUID } from "node:crypto";
import { Elysia } from "elysia";
import { env } from "../config/env";
import { requireAuthenticated } from "../middlewares/authentication";
import type { TokenService } from "../services/token.service";
import { HttpError } from "../utils/http-error";
import { errorResponse } from "../utils/response";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Headers that must never be trusted from external clients on proxied routes. */
const STRIPPED_CLIENT_HEADERS = new Set([
  "x-user-id",
  "x-user-role",
  "x-internal-service-key",
  "x-internal-token",
]);

export interface GatewayProxyOptions {
  assessmentServiceUrl?: string;
  ragServiceUrl?: string;
  fetchImpl?: typeof fetch;
}

interface GatewayContext {
  body?: unknown;
  request: Request;
  params: { "*"?: string };
  tokenService: TokenService;
}

function isBlockedInternalPath(subpath: string): boolean {
  const normalized = subpath.replace(/^\/+/, "").toLowerCase();
  return normalized === "internal" || normalized.startsWith("internal/");
}

function isPublicHealthPath(subpath: string): boolean {
  const normalized = subpath.replace(/^\/+/, "").toLowerCase();
  return normalized === "health" || normalized.startsWith("health/");
}

function buildTargetUrl(baseUrl: string, subpath: string, originalUrl: string): string {
  const parsed = new URL(originalUrl);
  const cleanSubpath = subpath.replace(/^\/+/, "");
  const pathPart = cleanSubpath ? `/${cleanSubpath}` : "/";
  return `${baseUrl.replace(/\/+$/, "")}${pathPart}${parsed.search}`;
}

async function forwardRequest(
  context: GatewayContext,
  upstreamBaseUrl: string,
  serviceName: string,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const subpath = context.params["*"] ?? "";

  if (isBlockedInternalPath(subpath)) {
    throw new HttpError(403, "FORBIDDEN", "Internal service routes cannot be accessed through the public gateway");
  }

  const outboundHeaders = new Headers();
  context.request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP_HEADERS.has(lower) && !STRIPPED_CLIENT_HEADERS.has(lower)) {
      outboundHeaders.set(key, value);
    }
  });

  const incomingCorrelationId = context.request.headers.get("x-correlation-id")?.trim();
  const correlationId = incomingCorrelationId && incomingCorrelationId.length <= 128
    ? incomingCorrelationId
    : randomUUID();
  outboundHeaders.set("x-correlation-id", correlationId);

  if (!isPublicHealthPath(subpath)) {
    const principal = await requireAuthenticated(context.request.headers, context.tokenService);
    outboundHeaders.set("x-user-id", principal.userId);
    outboundHeaders.set("x-user-role", principal.role);
  }

  const targetUrl = buildTargetUrl(upstreamBaseUrl, subpath, context.request.url);
  const method = context.request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";

  let outboundBody: RequestInit["body"];
  if (hasBody) {
    if (context.request.bodyUsed) {
      if (typeof context.body === "string" || context.body instanceof ArrayBuffer || context.body instanceof Uint8Array) {
        outboundBody = context.body as RequestInit["body"];
      } else if (context.body !== undefined) {
        outboundBody = JSON.stringify(context.body);
      }
    } else {
      outboundBody = await context.request.arrayBuffer();
    }
  }

  let upstreamResponse: Response;
  try {
    upstreamResponse = await fetchImpl(targetUrl, {
      method,
      headers: outboundHeaders,
      body: outboundBody,
      redirect: "manual",
    });
  } catch {
    return new Response(
      JSON.stringify(errorResponse("BAD_GATEWAY", `Upstream service ${serviceName} is unavailable`)),
      {
        status: 502,
        headers: {
          "content-type": "application/json",
          "x-correlation-id": correlationId,
        },
      },
    );
  }

  const responseHeaders = new Headers();
  upstreamResponse.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      responseHeaders.set(key, value);
    }
  });
  responseHeaders.set("x-correlation-id", correlationId);

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers: responseHeaders,
  });
}

/**
 * M1 Gateway proxy routes for downstream microservices:
 * - /api/v1/assessments/* -> M3 Assessment Service (:4003)
 * - /api/v1/rag/*         -> M4 RAG AI Tutor Service (:4004)
 */
export function createGatewayRoutes(options: GatewayProxyOptions = {}) {
  const assessmentUrl = options.assessmentServiceUrl ?? env.M3_ASSESSMENT_SERVICE_URL;
  const ragUrl = options.ragServiceUrl ?? env.M4_RAG_SERVICE_URL;
  const fetchImpl = options.fetchImpl ?? fetch;

  const forwardAssessmentSubpath = (rawContext: unknown) => {
    const ctx = rawContext as GatewayContext;
    const pathname = new URL(ctx.request.url).pathname;
    const fullSubpath = pathname.replace(/^\/api\/v1\/?/, "");
    return forwardRequest(
      { ...ctx, params: { "*": fullSubpath } },
      assessmentUrl,
      "assessment-service (M3)",
      fetchImpl,
    );
  };

  return new Elysia({ name: "gateway-routes", prefix: "/api/v1" })
    .all("/assessments/*", async (rawContext) => {
      return forwardRequest(rawContext as unknown as GatewayContext, assessmentUrl, "assessment-service (M3)", fetchImpl);
    })
    .all("/lessons/:lessonId/quiz", forwardAssessmentSubpath)
    .all("/lessons/:lessonId/quiz/*", forwardAssessmentSubpath)
    .all("/quiz/questions/*", forwardAssessmentSubpath)
    .all("/lessons/:lessonId/coding-assignment", forwardAssessmentSubpath)
    .all("/lessons/:lessonId/coding-assignments", forwardAssessmentSubpath)
    .all("/coding-assignments/*", forwardAssessmentSubpath)
    .all("/coding-test-cases/*", forwardAssessmentSubpath)
    .all("/judge/*", forwardAssessmentSubpath)
    .all("/code-submissions/*", forwardAssessmentSubpath)
    .all("/courses/:courseId/submissions", forwardAssessmentSubpath)
    .all("/lessons/:lessonId/submissions", forwardAssessmentSubpath)
    .all("/rag/*", async (rawContext) => {
      return forwardRequest(rawContext as unknown as GatewayContext, ragUrl, "rag-service (M4)", fetchImpl);
    });
}

import { beforeAll, describe, expect, it } from "bun:test";
import { createApp } from "@/app";
import { createTokenServiceFromEnvironment, type TokenService } from "@/services/token.service";
import { UserRole } from "@/types";

describe("M1 Gateway Proxy & CORS", () => {
  let tokenService: TokenService;
  let capturedRequests: Array<{ url: string; method: string; headers: Headers; body?: RequestInit["body"] }>;
  let app: Awaited<ReturnType<typeof createApp>>;

  beforeAll(async () => {
    tokenService = await createTokenServiceFromEnvironment();
    capturedRequests = [];

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("unreachable")) {
        throw new Error("ECONNREFUSED");
      }
      capturedRequests.push({
        url,
        method: init?.method ?? "GET",
        headers: new Headers(init?.headers),
        body: init?.body,
      });
      return new Response(JSON.stringify({ proxied: true, target: url }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }) as typeof fetch;

    app = await createApp({
      allowedOrigins: ["http://localhost:3000", "http://localhost:3001"],
      environment: "test",
      tokenService,
      gateway: {
        assessmentServiceUrl: "http://assessment.internal:4003",
        ragServiceUrl: "http://rag.internal:4004",
        fetchImpl: mockFetch,
      },
    });
  });

  it("rejects unauthenticated requests to M3 assessment proxy with 401", async () => {
    const res = await app.handle(new Request("http://localhost/api/v1/assessments/learner/assessments/123"));
    expect(res.status).toBe(401);
  });

  it("blocks external access to /internal/* paths via gateway with 403", async () => {
    const token = await tokenService.issueAccessToken({
      id: "550e8400-e29b-41d4-a716-446655440000",
      role: UserRole.Admin,
    });
    const res = await app.handle(
      new Request("http://localhost/api/v1/assessments/internal/v1/judge-results", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),
    );
    expect(res.status).toBe(403);
  });

  it("proxies authenticated M3 requests, strips spoofed headers, and injects verified identity", async () => {
    capturedRequests.length = 0;
    const userId = "550e8400-e29b-41d4-a716-446655440000";
    const token = await tokenService.issueAccessToken({ id: userId, role: UserRole.Instructor });

    const res = await app.handle(
      new Request("http://localhost/api/v1/assessments/instructor/assessments?courseId=abc", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-User-Id": "spoofed-user",
          "X-User-Role": "Admin",
          "X-Internal-Service-Key": "spoofed-key",
        },
      }),
    );

    expect(res.status).toBe(200);
    expect(capturedRequests).toHaveLength(1);
    const forwarded = capturedRequests[0]!;
    expect(forwarded.url).toBe("http://assessment.internal:4003/instructor/assessments?courseId=abc");
    expect(forwarded.headers.get("x-user-id")).toBe(userId);
    expect(forwarded.headers.get("x-user-role")).toBe("Instructor");
    expect(forwarded.headers.get("x-internal-service-key")).toBeNull();
    expect(forwarded.headers.get("x-correlation-id")).toBeTruthy();
    expect(res.headers.get("x-correlation-id")).toBe(forwarded.headers.get("x-correlation-id"));
  });

  it("proxies authenticated M4 RAG requests to :4004", async () => {
    capturedRequests.length = 0;
    const userId = "550e8400-e29b-41d4-a716-446655440001";
    const token = await tokenService.issueAccessToken({ id: userId, role: UserRole.Learner });

    const res = await app.handle(
      new Request("http://localhost/api/v1/rag/conversations", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-Correlation-Id": "trace-xyz-123",
        },
        body: JSON.stringify({ courseId: "c-1", message: "Explain recursion" }),
      }),
    );

    expect(res.status).toBe(200);
    expect(capturedRequests).toHaveLength(1);
    const forwarded = capturedRequests[0]!;
    expect(forwarded.url).toBe("http://rag.internal:4004/conversations");
    expect(forwarded.headers.get("x-user-id")).toBe(userId);
    expect(forwarded.headers.get("x-user-role")).toBe("Learner");
    expect(forwarded.headers.get("x-correlation-id")).toBe("trace-xyz-123");
  });

  it("returns 502 BAD_GATEWAY when upstream service is unreachable", async () => {
    const downApp = await createApp({
      allowedOrigins: ["http://localhost:3000"],
      environment: "test",
      tokenService,
      gateway: {
        assessmentServiceUrl: "http://unreachable:4003",
        ragServiceUrl: "http://unreachable:4004",
        fetchImpl: (async () => {
          throw new Error("ECONNREFUSED");
        }) as unknown as typeof fetch,
      },
    });
    const token = await tokenService.issueAccessToken({
      id: "550e8400-e29b-41d4-a716-446655440002",
      role: UserRole.Learner,
    });

    const res = await downApp.handle(
      new Request("http://localhost/api/v1/rag/conversations", {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );

    expect(res.status).toBe(502);
    const body = await res.json() as { success: boolean; error: { code: string } };
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("BAD_GATEWAY");
  });

  it("allows configured CORS origins and withholds header for disallowed origins", async () => {
    const allowed = await app.handle(
      new Request("http://localhost/health", {
        headers: { Origin: "http://localhost:3001" },
      }),
    );
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:3001");
    expect(allowed.headers.get("access-control-allow-credentials")).toBe("true");

    const disallowed = await app.handle(
      new Request("http://localhost/health", {
        headers: { Origin: "https://evil.example.com" },
      }),
    );
    expect(disallowed.headers.get("access-control-allow-origin")).toBeNull();
  });
});

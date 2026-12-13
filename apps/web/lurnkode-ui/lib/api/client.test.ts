import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  API_ERROR_CODES,
  ApiClientError,
  apiClient,
  apiClientWithMeta,
  clearStoredToken,
  getStoredToken,
  isApiErrorCode,
  isRetryableApiError,
  setStoredToken,
} from "./client";

describe("api/client", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    clearStoredToken();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    localStorage.clear();
    clearStoredToken();
  });

  it("parses standard { data } envelope and attaches Authorization header", async () => {
    setStoredToken("token-123");
    let capturedAuth: string | null = null;
    let capturedUrl = "";

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      const headers = new Headers(init?.headers);
      capturedAuth = headers.get("Authorization");
      return new Response(JSON.stringify({ success: true, data: { id: "c1" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const result = await apiClient<{ id: string }>("/api/v1/courses", {
      query: { page: 2, search: "python", unused: undefined },
    });

    expect(result).toEqual({ id: "c1" });
    expect(capturedUrl).toBe("/api/backend/api/v1/courses?page=2&search=python");
    expect(capturedAuth).toBe("Bearer token-123");
  });

  it("returns data and pagination meta with apiClientWithMeta", async () => {
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          data: [{ id: "1" }],
          meta: { page: 1, limit: 20, totalItems: 42, totalPages: 3 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const res = await apiClientWithMeta<Array<{ id: string }>>("/api/v1/courses");
    expect(res.data).toEqual([{ id: "1" }]);
    expect(res.meta).toEqual({
      page: 1,
      limit: 20,
      totalItems: 42,
      totalPages: 3,
    });
  });

  it("returns null on 204 No Content", async () => {
    globalThis.fetch = mock(async () => new Response(null, { status: 204 })) as unknown as typeof fetch;
    const result = await apiClient<void>("/api/v1/courses/1", { method: "DELETE" });
    expect(result).toBeNull();
  });

  it("throws ApiClientError when backend returns { error } envelope", async () => {
    globalThis.fetch = mock(async () => {
      return new Response(
        JSON.stringify({
          success: false,
          error: {
            code: API_ERROR_CODES.COURSE_PREREQUISITE_NOT_MET,
            message: "Complete prerequisite first",
            details: { missingCourseId: "c0" },
          },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiClient("/api/v1/courses/c1/enroll", { method: "POST" });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect(isApiErrorCode(caught, API_ERROR_CODES.COURSE_PREREQUISITE_NOT_MET)).toBe(true);
    expect((caught as ApiClientError).statusCode).toBe(403);
    expect((caught as ApiClientError).details).toEqual({ missingCourseId: "c0" });
  });

  it("attempts refresh token flow on 401 and retries original request", async () => {
    setStoredToken("expired-token");
    const calls: string[] = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);

      if (url.endsWith("/api/v1/auth/refresh")) {
        return new Response(
          JSON.stringify({ data: { accessToken: "fresh-token" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      const headers = new Headers(init?.headers);
      if (headers.get("Authorization") === "Bearer expired-token") {
        return new Response(
          JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ data: { ok: true } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const result = await apiClient<{ ok: boolean }>("/api/v1/auth/me");
    expect(result).toEqual({ ok: true });
    expect(getStoredToken()).toBe("fresh-token");
    expect(calls).toEqual([
      "/api/backend/api/v1/auth/me",
      "/api/backend/api/v1/auth/refresh",
      "/api/backend/api/v1/auth/me",
    ]);
  });

  it("clears token when refresh fails on 401", async () => {
    setStoredToken("expired-token");

    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/auth/refresh")) {
        return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Invalid" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    await expect(apiClient("/api/v1/auth/me")).rejects.toThrow(ApiClientError);
    expect(getStoredToken()).toBeNull();
  });

  it("identifies retryable network/503 errors", async () => {
    globalThis.fetch = mock(async () => {
      throw new Error("Connection refused");
    }) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiClient("/api/v1/courses");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect(isApiErrorCode(caught, API_ERROR_CODES.NETWORK_ERROR)).toBe(true);
    expect(isRetryableApiError(caught)).toBe(true);
    expect(isRetryableApiError(new ApiClientError(400, "VALIDATION_ERROR", "Bad"))).toBe(false);
  });
});

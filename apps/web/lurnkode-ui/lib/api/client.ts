import { ApiMeta, ApiResponse } from "./types";

export function getApiBaseUrl(): string {
  // Browser requests stay same-origin; the Next.js route handler forwards them
  // to the backend using the server-only API_URL environment variable.
  if (typeof window !== "undefined") return "/api/backend";

  return process.env.API_URL?.replace(/\/+$/, "") || "http://localhost:8000";
}

export const API_BASE_URL = getApiBaseUrl();

const ACCESS_TOKEN_KEY = "lurnkode_access_token";

export const API_ERROR_CODES = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  SEQUENTIAL_PREREQUISITE_FAILED: "SEQUENTIAL_PREREQUISITE_FAILED",
  PREREQUISITE_NOT_MET: "PREREQUISITE_NOT_MET",
  COURSE_PREREQUISITE_NOT_MET: "COURSE_PREREQUISITE_NOT_MET",
  SELF_ENROLLMENT_FORBIDDEN: "SELF_ENROLLMENT_FORBIDDEN",
  NETWORK_ERROR: "NETWORK_ERROR",
  HTTP_ERROR: "HTTP_ERROR",
  SERVICE_UNAVAILABLE: "SERVICE_UNAVAILABLE",
  JUDGE_UNAVAILABLE: "JUDGE_UNAVAILABLE",
} as const;

export type ApiErrorCode =
  | (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES]
  | (string & {});

export class ApiClientError extends Error {
  constructor(
    public statusCode: number,
    public code: ApiErrorCode,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export function isApiErrorCode(
  err: unknown,
  code: ApiErrorCode,
): err is ApiClientError {
  return err instanceof ApiClientError && err.code === code;
}

export function isRetryableApiError(err: unknown): boolean {
  if (!(err instanceof ApiClientError)) return false;
  return (
    err.statusCode === 0 ||
    err.statusCode === 502 ||
    err.statusCode === 503 ||
    err.statusCode === 504 ||
    err.code === API_ERROR_CODES.NETWORK_ERROR ||
    err.code === API_ERROR_CODES.SERVICE_UNAVAILABLE ||
    err.code === API_ERROR_CODES.JUDGE_UNAVAILABLE
  );
}

/**
 * Access token storage helpers (safe for both browser and SSR)
 */
export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function setStoredToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(ACCESS_TOKEN_KEY, token);
  document.cookie = `${ACCESS_TOKEN_KEY}=${encodeURIComponent(token)}; path=/; max-age=604800; SameSite=Lax`;
}

export function clearStoredToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  document.cookie = `${ACCESS_TOKEN_KEY}=; path=/; max-age=0; SameSite=Lax`;
}

export interface RequestOptions extends RequestInit {
  token?: string;
  query?: Record<string, string | number | boolean | undefined | null>;
  baseUrl?: string;
}

const AUTH_NO_REFRESH_PATHS = [
  "/api/v1/auth/refresh",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
];

let inFlightRefresh: Promise<string | null> | null = null;

async function refreshAccessToken(baseUrl: string): Promise<string | null> {
  if (typeof window === "undefined") return null;

  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${baseUrl}/api/v1/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "include",
      });

      if (!response.ok) {
        clearStoredToken();
        return null;
      }

      const json = (await response.json()) as ApiResponse<{
        accessToken?: string;
      }>;
      const newToken = json?.data?.accessToken;
      if (json?.success === false || !newToken) {
        clearStoredToken();
        return null;
      }

      setStoredToken(newToken);
      return newToken;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

function buildRequestUrl(
  baseUrl: string,
  endpoint: string,
  query?: RequestOptions["query"],
): string {
  let url = endpoint.startsWith("http") ? endpoint : `${baseUrl}${endpoint}`;

  if (query) {
    const searchParams = new URLSearchParams();
    Object.entries(query).forEach(([key, val]) => {
      if (val !== undefined && val !== null) {
        searchParams.append(key, String(val));
      }
    });
    const queryString = searchParams.toString();
    if (queryString) {
      url += (url.includes("?") ? "&" : "?") + queryString;
    }
  }

  return url;
}

async function executeRequest<T>(
  endpoint: string,
  options: RequestOptions = {},
  hasRetried = false,
): Promise<{ data: T; meta?: ApiMeta }> {
  const {
    token,
    query,
    baseUrl: customBaseUrl,
    headers: customHeaders,
    ...fetchOptions
  } = options;

  const authBaseUrl = getApiBaseUrl();
  const baseUrl =
    customBaseUrl !== undefined
      ? customBaseUrl.replace(/\/+$/, "")
      : authBaseUrl;
  const url = buildRequestUrl(baseUrl, endpoint, query);
  const activeToken = token ?? getStoredToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...(customHeaders as Record<string, string>),
  };

  if (activeToken) {
    headers["Authorization"] = `Bearer ${activeToken}`;
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      headers,
      credentials: "include", // Đảm bảo cookie refresh_token (HttpOnly) được gửi kèm
    });

    const canAttemptRefresh =
      response.status === 401 &&
      !hasRetried &&
      !token &&
      !AUTH_NO_REFRESH_PATHS.some((path) => endpoint.includes(path));

    if (canAttemptRefresh) {
      const refreshedToken = await refreshAccessToken(authBaseUrl);
      if (refreshedToken) {
        return executeRequest<T>(
          endpoint,
          { ...options, token: refreshedToken },
          true,
        );
      }
    }

    if (response.status === 204) {
      return { data: null as T };
    }

    let json: ApiResponse<T> | null = null;
    try {
      json = (await response.json()) as ApiResponse<T>;
    } catch {
      json = null;
    }

    if (!response.ok || json?.success === false || json?.error) {
      const err = json?.error || {
        code:
          response.status === 401
            ? API_ERROR_CODES.UNAUTHORIZED
            : response.status === 403
              ? API_ERROR_CODES.FORBIDDEN
              : response.status === 404
                ? API_ERROR_CODES.NOT_FOUND
                : API_ERROR_CODES.HTTP_ERROR,
        message: response.statusText || "Request failed",
      };
      throw new ApiClientError(
        response.status,
        err.code,
        err.message,
        err.details,
      );
    }

    if (
      json &&
      typeof json === "object" &&
      !Array.isArray(json) &&
      "data" in json
    ) {
      return {
        data: (json as { data: T }).data,
        meta: "meta" in json ? (json as { meta?: ApiMeta }).meta : undefined,
      };
    }

    return { data: json as unknown as T };
  } catch (err: unknown) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    const message = err instanceof Error ? err.message : "Network error";
    throw new ApiClientError(0, API_ERROR_CODES.NETWORK_ERROR, message);
  }
}

export async function apiClient<T>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<T> {
  const result = await executeRequest<T>(endpoint, options);
  return result.data;
}

export async function apiClientWithMeta<T>(
  endpoint: string,
  options: RequestOptions = {},
): Promise<{ data: T; meta?: ApiMeta }> {
  return executeRequest<T>(endpoint, options);
}

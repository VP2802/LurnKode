import {
  InvalidInput,
  InvalidOutput,
  ProviderFailure,
  RequestCancelled,
  type ProviderFailureKind,
} from "../../domain/errors.ts";
import { throwIfCancelled } from "../../services/cancellation.ts";

export interface ProviderPolicy {
  maxAttempts?: number;
}
interface Options extends ProviderPolicy {
  url: string;
  init: RequestInit;
  timeoutMs: number;
  signal?: AbortSignal;
  request?: (url: string, init: RequestInit) => Promise<Response>;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  random?: () => number;
}
const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new RequestCancelled());
      return;
    }
    const stop = () => {
      clearTimeout(timer);
      reject(new RequestCancelled());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}
function failureKind(status: number): ProviderFailureKind {
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "access_denied";
  if (status >= 500 || status === 408) return "unavailable";
  return "invalid_request";
}
function retryAfter(response: Response): number | undefined {
  const value = response.headers.get("retry-after");
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : undefined;
}

/** One total deadline; at most one retry by default. Provider response bodies never enter errors. */
export async function requestProviderJson(options: Options): Promise<unknown> {
  const maxAttempts = options.maxAttempts ?? 2;
  if (
    !Number.isSafeInteger(maxAttempts) ||
    maxAttempts < 1 ||
    maxAttempts > 3 ||
    !Number.isSafeInteger(options.timeoutMs) ||
    options.timeoutMs < 1
  )
    throw new InvalidInput("Invalid provider request policy");
  throwIfCancelled(options.signal);
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([options.signal, deadline])
    : deadline;
  const request = options.request ?? fetch;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    throwIfCancelled(options.signal);
    if (deadline.aborted) throw new ProviderFailure("timeout", attempt - 1);
    let response: Response;
    try {
      response = await request(options.url, {
        ...options.init,
        signal,
        redirect: "error",
      });
    } catch {
      if (options.signal?.aborted) throw new RequestCancelled();
      if (deadline.aborted) throw new ProviderFailure("timeout", attempt);
      if (attempt === maxAttempts)
        throw new ProviderFailure("network", attempt);
      try {
        await (options.wait ?? pause)(
          250 * 2 ** (attempt - 1) + (options.random ?? Math.random)() * 100,
          signal,
        );
      } catch {
        if (options.signal?.aborted) throw new RequestCancelled();
        throw new ProviderFailure("timeout", attempt);
      }
      continue;
    }
    if (!response.ok) {
      const after = retryAfter(response);
      await response.body?.cancel().catch(() => {});
      const delay =
        after ??
        250 * 2 ** (attempt - 1) + (options.random ?? Math.random)() * 100;
      if (
        !RETRYABLE.has(response.status) ||
        attempt === maxAttempts ||
        delay > 2000
      )
        throw new ProviderFailure(failureKind(response.status), attempt, after);
      try {
        await (options.wait ?? pause)(delay, signal);
      } catch {
        if (options.signal?.aborted) throw new RequestCancelled();
        throw new ProviderFailure("timeout", attempt);
      }
      continue;
    }
    try {
      const body = await response.text();
      throwIfCancelled(options.signal);
      if (deadline.aborted) throw new ProviderFailure("timeout", attempt);
      if (body.length > 256000)
        throw new InvalidOutput("Provider response exceeds size limit");
      return JSON.parse(body);
    } catch (error) {
      if (options.signal?.aborted) throw new RequestCancelled();
      if (deadline.aborted) throw new ProviderFailure("timeout", attempt);
      if (error instanceof InvalidOutput) throw error;
      throw new InvalidOutput("Provider returned invalid JSON");
    }
  }
  throw new ProviderFailure("unavailable", maxAttempts);
}

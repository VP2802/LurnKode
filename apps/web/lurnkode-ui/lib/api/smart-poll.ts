export interface SmartPollOptions<T> {
  /** Function that fetches the latest attempt state from M3 (DB-backed, never M6). */
  fetchFn: () => Promise<T>;
  /** Returns true once grading has reached a terminal state. */
  isDone: (result: T) => boolean;
  /** Total polling window in ms (default: 60_000ms for Render Free 0.1 vCPU). */
  maxWindowMs?: number;
  /** Interval during the initial fast window (default: 2000ms). */
  initialIntervalMs?: number;
  /** Duration of the initial fast window before slowing down (default: 15_000ms). */
  fastWindowMs?: number;
  /** Interval after the fast window expires (default: 4000ms). */
  slowIntervalMs?: number;
  /** Max backoff delay when hitting transient 429 / 5xx / network errors (default: 8000ms). */
  maxErrorBackoffMs?: number;
  /** Optional AbortSignal to stop polling immediately on component unmount. */
  signal?: AbortSignal;
  /** Testability hooks (default to browser globals). */
  now?: () => number;
  getVisibilityState?: () => DocumentVisibilityState;
  subscribeVisibility?: (listener: () => void) => () => void;
  scheduleTimeout?: (cb: () => void, ms: number) => ReturnType<typeof setTimeout>;
  cancelTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

function getErrorStatusCode(err: unknown): number | undefined {
  if (typeof err === "object" && err !== null && "statusCode" in err) {
    const code = (err as { statusCode?: unknown }).statusCode;
    return typeof code === "number" ? code : undefined;
  }
  return undefined;
}

/**
 * Returns true if the error is transient (rate limit 429, server 5xx, timeout 408, or network failure)
 * and polling should back off rather than aborting.
 */
export function isTransientPollError(err: unknown): boolean {
  const status = getErrorStatusCode(err);
  if (status === undefined) return true; // Network/fetch TypeError or unknown transient failure
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Smart polling utility for asynchronous M3/M6 grading results:
 * - Adaptive interval: 2000ms for the first 15s, then 4000ms up to 60s.
 * - Visibility-aware: pauses while tab is hidden; polls immediately when tab becomes visible.
 * - Resilient: backs off on 429 / 5xx / network errors without failing the attempt.
 */
export async function smartPoll<T>(options: SmartPollOptions<T>): Promise<T | null> {
  const {
    fetchFn,
    isDone,
    maxWindowMs = 60_000,
    initialIntervalMs = 2000,
    fastWindowMs = 15_000,
    slowIntervalMs = 4000,
    maxErrorBackoffMs = 8000,
    signal,
    now = () => Date.now(),
    getVisibilityState = () =>
      typeof document !== "undefined" ? document.visibilityState : "visible",
    subscribeVisibility = (listener: () => void) => {
      if (typeof document === "undefined") return () => {};
      document.addEventListener("visibilitychange", listener);
      return () => document.removeEventListener("visibilitychange", listener);
    },
    scheduleTimeout = (cb, ms) => setTimeout(cb, ms),
    cancelTimeout = (id) => clearTimeout(id),
  } = options;

  const startTime = now();
  const deadline = startTime + maxWindowMs;
  let lastResult: T | null = null;
  let consecutiveErrors = 0;

  const waitForNextTick = (delayMs: number): Promise<void> =>
    new Promise<void>((resolve) => {
      if (signal?.aborted) {
        resolve();
        return;
      }

      const remainingToDeadline = deadline - now();
      if (remainingToDeadline <= 0) {
        resolve();
        return;
      }

      let settled = false;
      let timerId: ReturnType<typeof setTimeout> | null = null;
      let deadlineTimerId: ReturnType<typeof setTimeout> | null = null;
      let unsubscribeVis: (() => void) | null = null;

      const finish = () => {
        if (settled) return;
        settled = true;
        if (timerId !== null) cancelTimeout(timerId);
        if (deadlineTimerId !== null) cancelTimeout(deadlineTimerId);
        unsubscribeVis?.();
        signal?.removeEventListener("abort", finish);
        resolve();
      };

      const onVisibilityChange = () => {
        if (settled) return;
        if (getVisibilityState() === "hidden") {
          // Pause the regular poll timer while tab is hidden
          if (timerId !== null) {
            cancelTimeout(timerId);
            timerId = null;
          }
        } else {
          // Tab became visible again -> trigger an immediate poll
          finish();
        }
      };

      signal?.addEventListener("abort", finish, { once: true });
      unsubscribeVis = subscribeVisibility(onVisibilityChange);

      // Always cap total wait by the overall polling deadline
      deadlineTimerId = scheduleTimeout(finish, remainingToDeadline);

      if (getVisibilityState() !== "hidden") {
        const clampedDelay = Math.max(0, Math.min(delayMs, remainingToDeadline));
        timerId = scheduleTimeout(finish, clampedDelay);
      }
      // If currently hidden, we wait for either visibilitychange -> "visible" or deadlineTimerId
    });

  while (now() < deadline && !signal?.aborted) {
    // If the tab is hidden right before polling, wait until it becomes visible (or deadline hits)
    if (getVisibilityState() === "hidden") {
      await waitForNextTick(deadline - now());
      if (now() >= deadline || signal?.aborted || getVisibilityState() === "hidden") {
        break;
      }
    }

    try {
      const result = await fetchFn();
      lastResult = result;
      consecutiveErrors = 0;
      if (isDone(result)) {
        return result;
      }
    } catch (err) {
      if (!isTransientPollError(err)) {
        // Non-retryable client error (e.g. 401/403/404): stop polling gracefully without failing the attempt
        return lastResult;
      }
      consecutiveErrors += 1;
    }

    if (now() >= deadline || signal?.aborted) {
      break;
    }

    const elapsed = now() - startTime;
    const baseDelay = elapsed < fastWindowMs ? initialIntervalMs : slowIntervalMs;
    const nextDelay =
      consecutiveErrors > 0
        ? Math.min(maxErrorBackoffMs, initialIntervalMs * 2 ** consecutiveErrors)
        : baseDelay;

    await waitForNextTick(nextDelay);
  }

  return lastResult;
}

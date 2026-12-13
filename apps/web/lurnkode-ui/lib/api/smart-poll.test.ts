import { describe, expect, test } from "bun:test";
import { isTransientPollError, smartPoll } from "./smart-poll";

describe("smartPoll", () => {
  test("uses adaptive intervals: 2000ms during first 15s, then 4000ms up to 60s", async () => {
    let clock = 0;
    const recordedDelays: number[] = [];
    let calls = 0;

    const result = await smartPoll({
      fetchFn: async () => {
        calls += 1;
        return { done: calls >= 11, calls };
      },
      isDone: (r) => r.done,
      maxWindowMs: 60_000,
      initialIntervalMs: 2000,
      fastWindowMs: 15_000,
      slowIntervalMs: 4000,
      now: () => clock,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
      scheduleTimeout: (cb, ms) => {
        // Ignore the outer deadline timeout (large ms) and record the poll interval timer
        if (ms <= 8000) {
          recordedDelays.push(ms);
          clock += ms;
          queueMicrotask(cb);
        }
        return 1 as unknown as ReturnType<typeof setTimeout>;
      },
      cancelTimeout: () => {},
    });

    expect(result).toEqual({ done: true, calls: 11 });
    // First 8 waits happen while elapsed < 15_000ms (0, 2k, 4k, 6k, 8k, 10k, 12k, 14k) -> 2000ms
    // Subsequent waits happen at elapsed >= 15_000ms (16k, 20k) -> 4000ms
    expect(recordedDelays.slice(0, 8)).toEqual([2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000]);
    expect(recordedDelays.slice(8)).toEqual([4000, 4000]);
  });

  test("pauses when tab is hidden and triggers immediate poll on visibility restore", async () => {
    let clock = 0;
    let visibility: DocumentVisibilityState = "visible";
    let visListener: (() => void) | null = null;
    let calls = 0;
    let scheduledCb: (() => void) | null = null;
    let scheduledMs = 0;

    const pollPromise = smartPoll({
      fetchFn: async () => {
        calls += 1;
        if (calls === 1) {
          // Immediately after first poll, user switches to another tab
          visibility = "hidden";
          return { done: false };
        }
        return { done: true, calls };
      },
      isDone: (r) => r.done,
      maxWindowMs: 60_000,
      initialIntervalMs: 2000,
      now: () => clock,
      getVisibilityState: () => visibility,
      subscribeVisibility: (listener) => {
        visListener = listener;
        return () => {
          visListener = null;
        };
      },
      scheduleTimeout: (cb, ms) => {
        if (ms <= 8000) {
          scheduledCb = cb;
          scheduledMs = ms;
        }
        return 1 as unknown as ReturnType<typeof setTimeout>;
      },
      cancelTimeout: () => {
        scheduledCb = null;
      },
    });

    // Wait a tick for the first poll to complete and enter hidden wait
    await new Promise((r) => setTimeout(r, 10));
    expect(calls).toBe(1);
    // While hidden, no regular 2000ms poll timer should be active
    expect(scheduledCb).toBeNull();
    expect(scheduledMs).toBe(0);

    // User returns to the tab 10s later -> immediate poll should fire without waiting 2000ms
    clock += 10_000;
    visibility = "visible";
    visListener?.();

    const result = await pollPromise;
    expect(calls).toBe(2);
    expect(result).toEqual({ done: true, calls: 2 });
  });

  test("backs off on transient 429 and 503 errors without throwing or failing", async () => {
    let clock = 0;
    const recordedDelays: number[] = [];
    let attempt = 0;

    const result = await smartPoll({
      fetchFn: async () => {
        attempt += 1;
        if (attempt === 1) throw Object.assign(new Error("Too Many Requests"), { statusCode: 429 });
        if (attempt === 2) throw Object.assign(new Error("Service Unavailable"), { statusCode: 503 });
        if (attempt === 3) throw Object.assign(new Error("Network error"), { statusCode: 0 });
        return { done: true, attempt };
      },
      isDone: (r) => r.done,
      maxWindowMs: 60_000,
      initialIntervalMs: 2000,
      maxErrorBackoffMs: 8000,
      now: () => clock,
      getVisibilityState: () => "visible",
      subscribeVisibility: () => () => {},
      scheduleTimeout: (cb, ms) => {
        if (ms <= 8000) {
          recordedDelays.push(ms);
          clock += ms;
          queueMicrotask(cb);
        }
        return 1 as unknown as ReturnType<typeof setTimeout>;
      },
      cancelTimeout: () => {},
    });

    expect(result).toEqual({ done: true, attempt: 4 });
    // Backoff schedule on consecutive errors: 2000*2^1 = 4000, 2000*2^2 = 8000, capped at 8000
    expect(recordedDelays).toEqual([4000, 8000, 8000]);
  });

  test("classifies transient vs fatal poll errors accurately", () => {
    expect(isTransientPollError({ statusCode: 429 })).toBe(true);
    expect(isTransientPollError({ statusCode: 503 })).toBe(true);
    expect(isTransientPollError({ statusCode: 0 })).toBe(true);
    expect(isTransientPollError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isTransientPollError({ statusCode: 401 })).toBe(false);
    expect(isTransientPollError({ statusCode: 403 })).toBe(false);
    expect(isTransientPollError({ statusCode: 404 })).toBe(false);
  });
});

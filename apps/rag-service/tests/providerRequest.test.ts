import { expect, test } from "bun:test";
import { requestProviderJson } from "../src/infra/http/providerRequest.ts";
import { ProviderFailure, RequestCancelled } from "../src/domain/errors.ts";

const options = {
  url: "https://provider.test",
  init: { method: "POST" },
  timeoutMs: 1000,
};
test("temporary 503 retries once, succeeds, and honors the attempt limit", async () => {
  let calls = 0;
  const delays: number[] = [];
  const result = await requestProviderJson({
    ...options,
    request: async () => {
      calls++;
      return calls === 1
        ? new Response(null, { status: 503 })
        : Response.json({ ok: true });
    },
    wait: async (ms) => {
      delays.push(ms);
    },
    random: () => 0,
  });
  expect(result).toEqual({ ok: true });
  expect(calls).toBe(2);
  expect(delays.length).toBe(1);
  calls = 0;
  await expect(
    requestProviderJson({
      ...options,
      maxAttempts: 1,
      request: async () => {
        calls++;
        return new Response(null, { status: 503 });
      },
    }),
  ).rejects.toBeInstanceOf(ProviderFailure);
  expect(calls).toBe(1);
});
test("permanent 403 and long Retry-After do not consume another request", async () => {
  for (const status of [403, 429]) {
    let calls = 0;
    try {
      await requestProviderJson({
        ...options,
        request: async () => {
          calls++;
          return new Response("secret provider detail", {
            status,
            headers: { "Retry-After": "60" },
          });
        },
        wait: async () => {
          throw new Error("Should not wait");
        },
      });
      throw new Error("Expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(ProviderFailure);
      expect(String(error)).not.toContain("secret provider detail");
    }
    expect(calls).toBe(1);
  }
});
test("cancellation reaches transport and prevents retries", async () => {
  const controller = new AbortController();
  let calls = 0;
  const result = requestProviderJson({
    ...options,
    signal: controller.signal,
    request: async (_url, init) => {
      calls++;
      return new Promise<Response>((_resolve, reject) =>
        init.signal!.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true },
        ),
      );
    },
  });
  controller.abort();
  await expect(result).rejects.toBeInstanceOf(RequestCancelled);
  expect(calls).toBe(1);
});
test("timeout is distinct from cancellation and malformed JSON is not retried", async () => {
  try {
    await requestProviderJson({
      ...options,
      timeoutMs: 5,
      request: async (_url, init) =>
        new Promise<Response>((_resolve, reject) =>
          init.signal!.addEventListener(
            "abort",
            () => reject(new Error("timeout")),
            { once: true },
          ),
        ),
    });
    throw new Error("Expected timeout");
  } catch (error) {
    expect(error).toBeInstanceOf(ProviderFailure);
    expect((error as ProviderFailure).kind).toBe("timeout");
  }
  let calls = 0;
  await expect(
    requestProviderJson({
      ...options,
      request: async () => {
        calls++;
        return new Response("invalid JSON");
      },
    }),
  ).rejects.toThrow();
  expect(calls).toBe(1);
});

import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cachedEmbeddings } from "../src/infra/embeddings/fileCache.ts";

test("embedding cache survives a new wrapper and separates text, purpose and model profile", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-cache-"));
  let calls = 0;
  const provider = {
    embed: async (texts: readonly string[]) => {
      calls += texts.length;
      return texts.map(() => [1, 0, 0]);
    },
  };
  const profile = { model: "test", dimension: 3, taskFormatVersion: "v1" };
  try {
    const cache = await cachedEmbeddings(
      provider,
      join(dir, "cache.json"),
      profile,
    );
    expect(await cache.embed(["question", "question"], "query")).toEqual([
      [1, 0, 0],
      [1, 0, 0],
    ]);
    expect(calls).toBe(1);
    const reopened = await cachedEmbeddings(
      provider,
      join(dir, "cache.json"),
      profile,
    );
    await reopened.embed(["question"], "query");
    expect(calls).toBe(1);
    await reopened.embed(["question"], "document");
    expect(calls).toBe(2);
    const changed = await cachedEmbeddings(provider, join(dir, "cache.json"), {
      ...profile,
      model: "other",
    });
    await changed.embed(["question"], "query");
    expect(calls).toBe(3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("concurrent identical queries share one provider request", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-cache-concurrent-"));
  let calls = 0;
  try {
    const cache = await cachedEmbeddings(
      {
        embed: async () => {
          calls++;
          await Promise.resolve();
          return [[1, 0, 0]];
        },
      },
      join(dir, "cache.json"),
      { model: "test", dimension: 3, taskFormatVersion: "v1" },
    );
    const results = await Promise.all([
      cache.embed(["same"], "query"),
      cache.embed(["same"], "query"),
    ]);
    expect(calls).toBe(1);
    expect(results).toEqual([[[1, 0, 0]], [[1, 0, 0]]]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("cancelling one cache subscriber does not cancel another, but the last subscriber aborts transport", async () => {
  const { RequestCancelled } = await import("../src/domain/errors.ts");
  const dir = await mkdtemp(join(tmpdir(), "rag-cache-abort-"));
  let resolveRequest!: (value: number[][]) => void;
  let signal: AbortSignal | undefined;
  try {
    const cache = await cachedEmbeddings(
      {
        embed: async (_texts, _purpose, options) => {
          signal = options?.signal;
          return new Promise((resolve) => {
            resolveRequest = resolve;
          });
        },
      },
      join(dir, "cache.json"),
      { model: "test", dimension: 3, taskFormatVersion: "v1" },
    );
    const one = new AbortController();
    const cancelled = cache.embed(["same"], "query", { signal: one.signal });
    const survivor = cache.embed(["same"], "query");
    one.abort();
    await expect(cancelled).rejects.toBeInstanceOf(RequestCancelled);
    expect(signal?.aborted).toBe(false);
    resolveRequest([[1, 0, 0]]);
    expect(await survivor).toEqual([[1, 0, 0]]);
    const two = new AbortController();
    const last = cache.embed(["different"], "query", { signal: two.signal });
    two.abort();
    await expect(last).rejects.toBeInstanceOf(RequestCancelled);
    expect(signal?.aborted).toBe(true);
    resolveRequest([[1, 0, 0]]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

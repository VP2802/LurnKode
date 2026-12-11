import { throwIfCancelled } from "../../services/cancellation.ts";
import { RequestCancelled } from "../../domain/errors.ts";
import { createHash } from "node:crypto";
import type {
  EmbeddingProvider,
  EmbeddingPurpose,
} from "../../services/ports/embeddingProvider.ts";
import { validateAndNormalizeVector } from "../../services/validation.ts";
import { validateEmbeddingInput } from "./validation.ts";
import { readJsonIfExists, writeJson } from "../files/jsonFile.ts";

interface EmbeddingProfile {
  model: string;
  dimension: number;
  taskFormatVersion: string;
}
function isCache(value: unknown): value is Record<string, number[]> {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.values(value).every(
      (vector) =>
        Array.isArray(vector) &&
        vector.every((n) => typeof n === "number" && Number.isFinite(n)),
    )
  );
}

/** Persistent vectors keyed by model profile, purpose and text hash. */
export async function cachedEmbeddings(
  provider: EmbeddingProvider,
  path: string,
  profile: EmbeddingProfile,
): Promise<EmbeddingProvider> {
  const saved = await readJsonIfExists(path);
  if (saved !== undefined && !isCache(saved))
    throw new Error("Invalid embedding cache");
  const entries: Record<string, number[]> = saved ?? {};
  type Pending = {
    controller: AbortController;
    promise: Promise<number[]>;
    users: number;
    settled: boolean;
  };
  const pending = new Map<string, Pending>();
  function subscribe(entry: Pending, signal?: AbortSignal): Promise<number[]> {
    entry.users++;
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = () => {
        if (done) return false;
        done = true;
        signal?.removeEventListener("abort", abort);
        entry.users--;
        if (!entry.users && !entry.settled) entry.controller.abort();
        return true;
      };
      const abort = () => {
        if (finish()) reject(new RequestCancelled());
      };
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
      entry.promise.then(
        (value) => {
          if (finish()) resolve(value);
        },
        (error) => {
          if (finish()) reject(error);
        },
      );
    });
  }
  let writes = Promise.resolve();
  async function vector(
    text: string,
    purpose: EmbeddingPurpose,
    signal?: AbortSignal,
  ): Promise<number[]> {
    throwIfCancelled(signal);
    const key = createHash("sha256")
      .update(JSON.stringify({ profile, purpose, text }))
      .digest("hex");
    if (Object.hasOwn(entries, key))
      return validateAndNormalizeVector(entries[key], profile.dimension);
    if (pending.get(key)?.controller.signal.aborted) pending.delete(key);
    if (!pending.has(key)) {
      const entry: Pending = {
        controller: new AbortController(),
        promise: Promise.resolve([]),
        users: 0,
        settled: false,
      };
      const request = (async () => {
        const result = await provider.embed([text], purpose, {
          signal: entry.controller.signal,
        });
        throwIfCancelled(entry.controller.signal);
        if (result.length !== 1)
          throw new Error("Expected one embedding vector");
        const normalized = validateAndNormalizeVector(
          result[0],
          profile.dimension,
        );
        entries[key] = normalized;
        writes = writes.catch(() => {}).then(() => writeJson(path, entries));
        await writes;
        return normalized;
      })().finally(() => {
        entry.settled = true;
        if (pending.get(key) === entry) pending.delete(key);
      });
      entry.promise = request;
      pending.set(key, entry);
    }
    return subscribe(pending.get(key)!, signal);
  }
  return {
    async embed(texts, purpose = "document", options = {}) {
      throwIfCancelled(options.signal);
      validateEmbeddingInput(texts, purpose);
      const vectors: number[][] = [];
      for (const text of texts)
        vectors.push([...(await vector(text, purpose, options.signal))]);
      return vectors;
    },
  };
}

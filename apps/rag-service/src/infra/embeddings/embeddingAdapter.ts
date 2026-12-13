import {
  requestProviderJson,
  type ProviderPolicy,
} from "../http/providerRequest.ts";
import type { RequestOptions } from "../../services/ports/requestOptions.ts";
import type {
  EmbeddingProvider,
  EmbeddingPurpose,
} from "../../services/ports/embeddingProvider.ts";
import { embeddingConfig } from "../../config.ts";
import {
  parseEmbeddingResponse,
  validateEmbeddingInput,
} from "./validation.ts";

export { validateVectors } from "./validation.ts";

type EmbeddingTransport = (url: string, init: RequestInit) => Promise<Response>;

export class GeminiEmbeddingAdapter implements EmbeddingProvider {
  constructor(
    private readonly apiKey: string,
    private readonly request: EmbeddingTransport = fetch,
    private readonly policy: ProviderPolicy = {},
  ) {
    if (!apiKey.trim()) throw new Error("GEMINI_API_KEY is required");
  }

  async embed(
    texts: readonly string[],
    purpose: EmbeddingPurpose = "document",
    options: RequestOptions = {},
  ): Promise<number[][]> {
    validateEmbeddingInput(texts, purpose);

    const vectors: number[][] = [];
    for (const text of texts) {
      const payload = await this.requestEmbedding(text, purpose, options);
      vectors.push(parseEmbeddingResponse(payload, embeddingConfig.dimension));
    }
    return vectors;
  }

  private async requestEmbedding(
    text: string,
    purpose: EmbeddingPurpose,
    options: RequestOptions,
  ): Promise<unknown> {
    const content =
      purpose === "query"
        ? `task: search result | query: ${text}`
        : `title: none | text: ${text}`;
    return requestProviderJson({
      url: `https://generativelanguage.googleapis.com/v1beta/models/${embeddingConfig.model}:embedContent`,
      timeoutMs: embeddingConfig.timeoutMs,
      maxAttempts: this.policy.maxAttempts,
      signal: options.signal,
      request: this.request,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKey,
        },
        body: JSON.stringify({
          content: { parts: [{ text: content }] },
          embedContentConfig: {
            outputDimensionality: embeddingConfig.dimension,
            autoTruncate: false,
          },
        }),
      },
    });
  }
}

export function createEmbeddingAdapter(
  apiKey = process.env.GEMINI_API_KEY,
  policy: ProviderPolicy = {},
): GeminiEmbeddingAdapter {
  if (!apiKey?.trim()) throw new Error("GEMINI_API_KEY is required");
  return new GeminiEmbeddingAdapter(apiKey, fetch, policy);
}

import { readFile, mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { ragConfigFromEnv, embeddingConfig } from "../config.ts";
import { createEmbeddingAdapter } from "../infra/embeddings/embeddingAdapter.ts";
import { cachedEmbeddings } from "../infra/embeddings/fileCache.ts";
import { createLlmAdapter } from "../infra/llm/llmAdapter.ts";
import { SqliteConversationRepository } from "../infra/conversations/sqliteConversationRepository.ts";
import { parseCorpus, type CorpusDocument } from "../services/corpus.ts";
import { loadStandaloneRag } from "./rag.ts";
import type { EmbeddingProvider } from "../services/ports/embeddingProvider.ts";
import type { LLMProvider } from "../services/ports/llmProvider.ts";

export const DEFAULT_CORPUS = new URL(
  "../../datasets/python-theory-mini/corpus.json",
  import.meta.url,
);
export const DEFAULT_DATASET = new URL(
  "../../datasets/python-theory-mini/dataset.json",
  import.meta.url,
);
export async function readCorpus(path: string | URL = DEFAULT_CORPUS) {
  return parseCorpus(JSON.parse(await readFile(path, "utf8")));
}

export async function createStandaloneRuntime(
  options: {
    corpus?: CorpusDocument[];
    corpusPath?: string;
    dataDir?: string;
    providerMaxAttempts?: number;
    providers?: { embeddings: EmbeddingProvider; generator: LLMProvider };
  } = {},
) {
  const corpus = options.corpus
    ? parseCorpus(options.corpus)
    : await readCorpus(options.corpusPath);
  const config = ragConfigFromEnv();
  const dataDir = resolve(options.dataDir ?? "standalone-data");
  // Providers are lazy: warm index/history can open without a model request.
  const embeddings = await cachedEmbeddings(
    options.providers?.embeddings ?? {
      embed: (texts, purpose, requestOptions) =>
        createEmbeddingAdapter(undefined, {
          maxAttempts: options.providerMaxAttempts,
        }).embed(texts, purpose, requestOptions),
    },
    join(dataDir, "embeddings.json"),
    embeddingConfig,
  );
  const generator = options.providers?.generator ?? {
    generate: (input, requestOptions) =>
      createLlmAdapter(undefined, undefined, {
        maxAttempts: options.providerMaxAttempts,
      }).generate(input, requestOptions),
  };
  const rag = await loadStandaloneRag({
    corpus,
    config,
    embeddings,
    generator,
    indexPath: join(dataDir, "index.json"),
  });
  await mkdir(dataDir, { recursive: true });
  const repository = new SqliteConversationRepository(
    join(dataDir, "conversations.sqlite"),
  );
  const session = rag.createChatSession(repository);
  let closed = false;
  return {
    rag,
    session,
    dataDir,
    corpus,
    close: () => {
      if (!closed) {
        closed = true;
        repository.close();
      }
    },
  };
}

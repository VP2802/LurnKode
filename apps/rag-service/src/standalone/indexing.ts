import { createHash } from "node:crypto";
import type { IndexedChunk } from "../domain/chunk.ts";
import type { RagConfig } from "../config.ts";
import { chunkMarkdown } from "../infra/chunkers/documentChunker.ts";
import type { CorpusDocument } from "../services/corpus.ts";

export function localChunks(
  corpus: CorpusDocument[],
  config: RagConfig,
): Omit<IndexedChunk, "embedding">[] {
  return corpus.flatMap((document) => {
    if (
      new TextEncoder().encode(document.textContent).byteLength >
      config.processing.maxBytes
    )
      throw new Error("Corpus document exceeds configured byte limit");
    const versionKey = createHash("sha256")
      .update(
        JSON.stringify({
          document,
          processing: config.processing,
          parser: config.parserVersion,
          chunker: config.chunkerVersion,
          model: config.embeddingModel,
          dimension: config.embeddingDim,
          format: config.embeddingTaskFormatVersion,
        }),
      )
      .digest("hex");
    const chunks = chunkMarkdown(document.textContent, config.processing.chunk);
    if (!chunks.length)
      throw new Error(`Document has no indexable content: ${document.title}`);
    return chunks.map((chunk) => ({
      ...chunk,
      id: `${document.materialId}:${versionKey}:${chunk.ordinal}`,
      materialId: document.materialId,
      courseId: document.courseId,
      // Local dataset IDs group evidence only; no LMS entities are implied.
      chapterId: document.materialId,
      lessonId: document.materialId,
      fileName: null,
      materialTitle: document.title,
      versionKey,
    }));
  });
}

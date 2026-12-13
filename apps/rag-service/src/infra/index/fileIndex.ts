import { createHash } from "node:crypto";
import type { IndexedChunk } from "../../domain/chunk.ts";
import type { EmbeddingProvider } from "../../services/ports/embeddingProvider.ts";
import { validateAndNormalizeVector } from "../../services/validation.ts";
import { readJsonIfExists, writeJson } from "../files/jsonFile.ts";
import { LocalVectorIndex } from "./localVectorIndex.ts";
export async function loadIndex(
  path: string,
  drafts: Omit<IndexedChunk, "embedding">[],
  dimension: number,
  embeddings: EmbeddingProvider,
): Promise<IndexedChunk[]> {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(drafts))
    .digest("hex");
  let chunks: IndexedChunk[] | undefined;
  const saved = await readJsonIfExists(path);
  if (saved !== undefined) {
    if (
      !saved ||
      typeof saved !== "object" ||
      !("version" in saved) ||
      saved.version !== 1 ||
      !("fingerprint" in saved) ||
      typeof saved.fingerprint !== "string" ||
      !("chunks" in saved) ||
      !Array.isArray(saved.chunks)
    ) {
      throw new Error(
        "Invalid local index; use a new data directory or restore a valid index file",
      );
    }
    if (saved.fingerprint === fingerprint) {
      if (saved.chunks.length !== drafts.length)
        throw new Error("Local index chunk count does not match corpus");
      chunks = saved.chunks as IndexedChunk[];
      for (let i = 0; i < drafts.length; i++) {
        const { embedding, ...metadata } = chunks[i];
        if (JSON.stringify(metadata) !== JSON.stringify(drafts[i]))
          throw new Error("Local index metadata does not match corpus");
        validateAndNormalizeVector(embedding, dimension);
      }
    }
  }
  if (!chunks) {
    const vectors = await embeddings.embed(
      drafts.map((c) => c.text),
      "document",
    );
    if (vectors.length !== drafts.length)
      throw new Error("Document embedding count mismatch");
    chunks = drafts.map((chunk, i) => ({
      ...chunk,
      embedding: validateAndNormalizeVector(vectors[i], dimension),
    }));
    // Validate completely before replacing a previous working index.
    new LocalVectorIndex(chunks, dimension);
    await writeJson(path, { version: 1, fingerprint, chunks });
  }

  return chunks;
}

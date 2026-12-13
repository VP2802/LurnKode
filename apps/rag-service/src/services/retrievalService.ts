import { throwIfCancelled } from "./cancellation.ts";
import { asksForCourseOverview, OVERVIEW_CHUNKS } from "./courseOverview.ts";
import { rankedHits } from "./ranking.ts";
import { resolveMaterial } from "./materialReference.ts";
import { generationConfig } from "../config.ts";
import type { RagConfig } from "../config.ts";
import type { RetrievalInput, RetrievalResult } from "../domain/retrieval.ts";
import type {
  RetrievalDependencies,
  RetrievalService,
} from "./ports/serviceContracts.ts";
import { AccessDenied, InvalidInput, InvalidOutput } from "../domain/errors.ts";
import {
  validateAndNormalizeVector,
  validateExternalId,
  validateRetrievalOptions,
  validateQuestion,
} from "./validation.ts";

export { MAX_QUESTION_CHARACTERS } from "./validation.ts";

const CODE_IDENTIFIER_CANDIDATE_MULTIPLIER = 8;
const MAX_CODE_IDENTIFIER_CANDIDATES = 100;
const CODE_IDENTIFIER_PATTERN =
  /\b[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*(?:\(\))?/g;

function extractCodeIdentifiers(text: string): string[] {
  const matches = text.match(CODE_IDENTIFIER_PATTERN) ?? [];
  return [...new Set(matches
    .filter((value) => /[_.]|[a-z][A-Z]/.test(value) || value.endsWith("()"))
    .map((value) => value.replace(/\(\)$/, "").toLowerCase()))];
}

function countIdentifierMatches(text: string, identifiers: readonly string[]) {
  return identifiers.filter((identifier) => {
    const escaped = identifier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(
      `(?:^|[^A-Za-z0-9_])${escaped}(?:$|[^A-Za-z0-9_])`,
      "i",
    ).test(text);
  }).length;
}

export function createRetrievalService(
  ports: RetrievalDependencies,
  config: RagConfig,
): RetrievalService {
  const snapshot = { ...config };
  return { retrieve: (input) => retrieveChunks(input, ports, snapshot) };
}

export async function retrieveChunks(
  input: RetrievalInput,
  ports: RetrievalDependencies,
  config: RagConfig,
): Promise<RetrievalResult> {
  throwIfCancelled(input.signal);
  const learnerId = validateExternalId(input.learnerId);
  const courseId = validateExternalId(input.courseId);
  const question = validateQuestion(input.question);
  const { topK, minScore, embeddingDim } = config;
  validateRetrievalOptions({ topK, minScore });
  if (!Number.isSafeInteger(embeddingDim) || embeddingDim < 1) {
    throw new InvalidInput("Embedding dimension must be a positive integer");
  }

  if (!(await ports.access.canAskCourse(learnerId, courseId)))
    throw new AccessDenied();

  const searchText = input.retrievalQuestion === undefined
    ? question
    : validateQuestion(input.retrievalQuestion);
  const codeIdentifiers = extractCodeIdentifiers(searchText);
  const candidateTopK = codeIdentifiers.length
    ? Math.min(
        MAX_CODE_IDENTIFIER_CANDIDATES,
        topK * CODE_IDENTIFIER_CANDIDATE_MULTIPLIER,
      )
    : topK;
  const catalog = ports.vectors.materials;
  const titles = catalog ? await catalog.list(courseId) : [];
  let material = resolveMaterial(question, titles);
  if (material === undefined && searchText !== question && !asksForCourseOverview(question))
    material = resolveMaterial(searchText, titles);
  if (material === null) return { courseId, question, hits: [], retrievalMode: "material" };
  if (catalog && material) {
    const chunks = await catalog.chunks(courseId, material.materialId, topK + 1);
    if (chunks.some(c => c.courseId !== courseId || c.materialId !== material.materialId))
      throw new InvalidOutput("Named material violates retrieval scope");
    if (chunks.some(c => c.materialTitle !== material.materialTitle))
      return { courseId, question, hits: [], retrievalMode: "material" };
    if (chunks.length <= topK && chunks.reduce((n, c) => n + c.text.length, 0) <= generationConfig.maxContextCharacters) {
      const hits = chunks.map(({ embedding, ...chunk }) => ({ ...chunk, score: 0 }));
      return { courseId, question, hits, retrievalMode: "material" };
    }
  }
  if (!material && asksForCourseOverview(question) && ports.vectors.courseOverview) {
    const chunks = await ports.vectors.courseOverview(courseId, OVERVIEW_CHUNKS);
    if (chunks.some(chunk => chunk.courseId !== courseId))
      throw new InvalidOutput("Overview violates course scope");
    const hits = chunks.map(({ embedding, ...chunk }) => {
      const text = chunk.text.slice(0, 2000);
      return { ...chunk, text, endOffset: chunk.startOffset + text.length, score: 0 };
    });
    return { courseId, question, hits, retrievalMode: "overview" };
  }

  const embeddings = await ports.embeddings.embed([searchText], "query", {
    signal: input.signal,
  });
  if (!Array.isArray(embeddings) || embeddings.length !== 1) {
    throw new InvalidOutput("Query embedding must contain exactly one vector");
  }
  let vector: number[];
  try {
    vector = validateAndNormalizeVector(embeddings[0], embeddingDim);
  } catch (error) {
    if (error instanceof InvalidInput)
      throw new InvalidOutput("Invalid query embedding vector");
    throw error;
  }

  throwIfCancelled(input.signal);
  const threshold = material ? -1 : minScore;
  const hits = await ports.vectors.search({ courseId, vector, topK: candidateTopK,
    minScore: codeIdentifiers.length ? -1 : threshold,
    ...(material ? { materialId: material.materialId } : {}),
  });
  if (!Array.isArray(hits))
    throw new InvalidOutput("Search result must be an array");
  for (const hit of hits) {
    if (
      !hit ||
      hit.courseId !== courseId ||
      (material && hit.materialId !== material.materialId) ||
      !Number.isFinite(hit.score) ||
      hit.score < -1 ||
      hit.score > 1
    ) {
      throw new InvalidOutput(
        "Search result violates course scope or score range",
      );
    }
  }
  const scoredHits = codeIdentifiers.length
    ? hits.map((hit) => ({
        ...hit,
        lexicalMatchCount: countIdentifierMatches(hit.text, codeIdentifiers),
      }))
    : hits;
  const selected = rankedHits(scoredHits, topK, threshold).map(
    ({ embedding: _, ...hit }) => hit,
  );
  if (material) {
    let remaining = generationConfig.maxContextCharacters;
    const scoped = selected.filter(hit => hit.materialTitle === material.materialTitle).flatMap(hit => {
      const text = hit.text.slice(0, remaining);
      remaining -= text.length;
      return text ? [{ ...hit, text, endOffset: hit.startOffset + text.length }] : [];
    });
    return { courseId, question, hits: scoped, retrievalMode: "material" };
  }
  return { courseId, question, hits: selected };
}

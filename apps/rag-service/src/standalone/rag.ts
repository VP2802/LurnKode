import type { RetrievalResult } from "../domain/retrieval.ts";
import { answerContext } from "../services/ranking.ts";
import { AccessDenied } from "../domain/errors.ts";
import type { RagConfig } from "../config.ts";
import type { EmbeddingProvider } from "../services/ports/embeddingProvider.ts";
import type { LLMProvider } from "../services/ports/llmProvider.ts";
import type { ConversationRepository } from "../services/ports/conversationRepository.ts";
import { createChatService } from "../services/chatService.ts";
import { createRetrievalService } from "../services/retrievalService.ts";
import {
  answerCourseQuestion,
  type AnswerDiagnostic,
} from "../services/answerService.ts";
import { LocalVectorIndex } from "../infra/index/localVectorIndex.ts";
import { parseCorpus, type CorpusDocument } from "../services/corpus.ts";
import { localChunks } from "./indexing.ts";
import { loadIndex } from "../infra/index/fileIndex.ts";
export { localChunks } from "./indexing.ts";
interface Options {
  corpus: CorpusDocument[];
  config: RagConfig;
  indexPath: string;
  embeddings: EmbeddingProvider;
  generator: LLMProvider;
}
const LOCAL_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
export async function loadStandaloneRag(options: Options) {
  const { embeddings, generator, indexPath } = options;
  const config = structuredClone(options.config);
  Object.freeze(config.processing.chunk);
  Object.freeze(config.processing);
  Object.freeze(config);
  const corpus = parseCorpus(options.corpus);
  const drafts = localChunks(corpus, config);
  const chunks = await loadIndex(
    indexPath,
    drafts,
    config.embeddingDim,
    embeddings,
  );
  const vectors = new LocalVectorIndex(chunks, config.embeddingDim);
  const courses = Object.freeze([...new Set(corpus.map((d) => d.courseId))]);
  const access = {
    canAskCourse: async (learnerId: string, courseId: string) =>
      learnerId === LOCAL_ID && courses.includes(courseId),
  };
  const retrieve = (
    question: string,
    courseId: string,
    minScore = config.minScore,
    signal?: AbortSignal,
  ) =>
    createRetrievalService(
      { access, embeddings, vectors },
      { ...config, minScore },
    ).retrieve({ learnerId: LOCAL_ID, courseId, question, signal });
  const answerRetrieved = (
    result: RetrievalResult,
    signal?: AbortSignal,
    onDiagnostic?: (event: AnswerDiagnostic) => void,
  ) => {
    if (!courses.includes(result.courseId)) throw new AccessDenied();
    return answerCourseQuestion(
      {
        learnerId: LOCAL_ID,
        courseId: result.courseId,
        question: result.question,
        signal,
        onDiagnostic,
      },
      {
        retrieval: {
          retrieve: async () => ({
            ...result,
            hits: answerContext(result, config.topK, config.minScore),
          }),
        },
        generator,
      },
    );
  };
  const answer = async (question: string, courseId: string) =>
    answerRetrieved(await retrieve(question, courseId));
  const createChatSession = (conversations: ConversationRepository) => ({
    learnerId: LOCAL_ID,
    chat: createChatService(
      { access, embeddings, vectors, generator, conversations },
      config,
    ),
  });
  return {
    courses,
    indexedChunks: chunks.length,
    retrieve,
    answer,
    config,
    createChatSession,
    answerRetrieved,
  };
}

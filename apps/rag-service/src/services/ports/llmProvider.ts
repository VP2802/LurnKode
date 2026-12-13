import type { RequestOptions } from "./requestOptions.ts";
import type { RetrievedChunk } from "../../domain/retrieval.ts";

export interface GeneratedAnswer {
  status: "answered" | "out_of_scope";
  answer: string;
  /** Optional note naming what in the question contradicts the source. */
  correction?: string;
  citedChunkIds: string[];
  evidence: { chunkId: string; quote: string }[];
}

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

export interface LLMProvider {
  generate(
    input: {
      question: string;
      replyLanguage?: "vi" | "en";
      repairLanguage?: boolean;
      contexts: readonly RetrievedChunk[];
      selectedMaterialTitle?: string;
      history?: readonly ConversationTurn[];
    },
    options?: RequestOptions,
  ): Promise<GeneratedAnswer>;
}

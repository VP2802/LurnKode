import { createAnswerService } from "../../src/services/answerService.ts";
import { createLlmAdapter } from "../../src/infra/llm/llmAdapter.ts";
import { embeddingConfig, ragConfigFromEnv } from "../../src/config.ts";
import {
  AccessDenied,
  InvalidInput,
  InvalidOutput,
  Unauthenticated,
} from "../../src/domain/errors.ts";
import { LmsCourseAccessClient } from "../../src/integrations/lms/clients/lmsCourseAccessClient.ts";
import { createEmbeddingAdapter } from "../../src/infra/embeddings/embeddingAdapter.ts";
import { connectPgvectorStore } from "../../src/integrations/lms/vector/connection.ts";
import { createRetrievalService } from "../../src/services/retrievalService.ts";
import {
  validateExternalId,
  validateQuestion,
} from "../../src/services/validation.ts";

function required(name: string): string {
  const value = process.env[name];
  if (!value?.trim()) throw new InvalidInput(`Missing ${name}`);
  return value;
}

export async function runCourseQuestion(command: "query" | "answer") {
  try {
    if (process.env.NODE_ENV === "production") {
      throw new InvalidInput(
        `Standalone ${command} CLI is for local integration only`,
      );
    }
    if (process.argv.length !== 4)
      throw new InvalidInput(
        `Usage: bun scripts/${command}.ts <course-uuid> <question>`,
      );
    const courseId = validateExternalId(process.argv[2]);
    const question = validateQuestion(process.argv[3]);
    const config = ragConfigFromEnv();
    const access = new LmsCourseAccessClient({
      baseUrl: required("M2_BASE_URL"),
      bearerToken: required("M1_ACCESS_TOKEN"),
      timeoutMs:
        process.env.M2_TIMEOUT_MS === undefined
          ? undefined
          : Number(process.env.M2_TIMEOUT_MS),
    });
    const learnerId = await access.getLearnerId();
    const embeddings = createEmbeddingAdapter(required("GEMINI_API_KEY"));
    const connection = connectPgvectorStore(
      required("M4_DATABASE_URL"),
      embeddingConfig,
    );
    try {
      const retrieval = createRetrievalService(
        { access, embeddings, vectors: connection.store },
        config,
      );
      const input = { learnerId, courseId, question };
      const result = command === "query"
        ? await retrieval.retrieve(input)
        : await createAnswerService({
            retrieval,
            generator: createLlmAdapter(),
          }).answer(input);
      console.log(JSON.stringify(result, null, 2));
    } finally {
      await connection.close();
    }
  } catch (error) {
    const message =
      error instanceof InvalidInput ||
      error instanceof InvalidOutput ||
      error instanceof AccessDenied ||
      error instanceof Unauthenticated
        ? error.message
        : "Check M1/M2 availability, provider credentials and database setup";
    const label = command === "query" ? "Query" : "Answer";
    console.error(`${label} failed: ${message}`);
    process.exitCode = 1;
  }
}

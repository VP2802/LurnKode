import { throwIfCancelled } from "./cancellation.ts";
import type { ConversationTurn } from "./ports/llmProvider.ts";
import type { RetrievalInput, RetrievedChunk } from "../domain/retrieval.ts";
import type { Citation } from "../domain/citation.ts";
import type { AnswerStatus } from "../domain/conversation.ts";
import type { LLMProvider, GeneratedAnswer } from "./ports/llmProvider.ts";
import type { RetrievalService } from "./ports/serviceContracts.ts";
import { InvalidInput, InvalidOutput } from "../domain/errors.ts";
import { validateExternalId, validateText } from "./validation.ts";
import { MAX_QUESTION_CHARACTERS } from "./retrievalService.ts";

import { replyLanguage } from "./replyLanguage.ts";

export const OUT_OF_SCOPE_ANSWER =
  "I could not find sufficient evidence in the course materials to answer this question. Please ask about topics covered in this course.";
const QUOTE_REPAIR_HINT =
  "\n\n[Your previous evidence quote did not exactly match the supplied source. If you can answer, copy the source quote exactly, preserving spelling and punctuation. Do not alter code identifiers. If evidence is insufficient, return out_of_scope.]";

export interface AnswerInput extends RetrievalInput {
  history?: readonly ConversationTurn[];
  onDiagnostic?: (event: AnswerDiagnostic) => void;
}

export interface AnswerDiagnostic {
  outcome:
    | "answered"
    | "no_hits"
    | "model_refusal"
    | "invalid_evidence"
    | "invalid_output";
  candidate?: GeneratedAnswer;
}

export interface CourseAnswer {
  courseId: string;
  question: string;
  status: AnswerStatus;
  answer: string;
  citations: Citation[];
}
export interface AnswerDependencies {
  retrieval: RetrievalService;
  generator: LLMProvider;
}
export function createAnswerService(ports: AnswerDependencies) {
  return {
    answer: (input: AnswerInput) => answerCourseQuestion(input, ports),
  };
}
export async function answerCourseQuestion(
  input: AnswerInput,
  ports: AnswerDependencies,
): Promise<CourseAnswer> {
  const courseId = validateExternalId(input.courseId);
  throwIfCancelled(input.signal);
  const question = validateText(input.question, "question").trim();
  const result = await ports.retrieval.retrieve({
    learnerId: input.learnerId,
    courseId,
    question,
    retrievalQuestion: input.retrievalQuestion,
    signal: input.signal,
  });
  throwIfCancelled(input.signal);
  if (
    result.courseId !== courseId ||
    !Array.isArray(result.hits) ||
    result.hits.some((hit) => hit.courseId !== courseId)
  ) {
    throw new InvalidOutput("Answer retrieval violates course scope");
  }
  const language = replyLanguage(question);
  const refusal: CourseAnswer = {
    courseId,
    question,
    status: "out_of_scope",
    answer: language === "vi"
      ? "Mình chưa tìm thấy đủ căn cứ trong học liệu để trả lời câu hỏi này. Bạn có thể hỏi về một chủ đề trong khóa học nhé."
      : OUT_OF_SCOPE_ANSWER,
    citations: [],
  };
  const refuse = (
    outcome: AnswerDiagnostic["outcome"],
    candidate?: GeneratedAnswer,
  ) => {
    input.onDiagnostic?.({ outcome, ...(candidate ? { candidate } : {}) });
    return refusal;
  };
  if (result.hits.length === 0) return refuse("no_hits");
  let repairedLanguage = false;
  const generateFor = (text: string) =>
    ports.generator.generate(
      {
        question: text, replyLanguage: language, repairLanguage: repairedLanguage, contexts: result.hits, history: input.history,
        ...(result.retrievalMode === "material" ? { selectedMaterialTitle: result.hits[0].materialTitle } : {}),
      },
      { signal: input.signal },
    );
  let generated = await generateFor(question);
  throwIfCancelled(input.signal);
  // The student named this source explicitly, so a refusal usually means the
  // wording (typo, wrong name, false premise) confused the model. Retry once.
  if (generated.status === "out_of_scope" && result.retrievalMode === "material") {
    generated = await generateFor(
      question +
        "\n\n[The student named this source, so it is available. Their wording may contain a wrong name or false premise: identify the intended meaning, state the correction, then answer.]",
    );
    throwIfCancelled(input.signal);
  }
  if (generated.status === "out_of_scope")
    return refuse("model_refusal", generated);
  let repairedQuote = false;
  while (true) {
    if (
      generated.status !== "answered" ||
      typeof generated.answer !== "string" ||
      !generated.answer.trim() ||
      generated.answer.includes("\0") ||
      generated.answer.length > 12000
    ) {
      input.onDiagnostic?.({ outcome: "invalid_output", candidate: generated });
      throw new InvalidOutput("Invalid generated answer");
    }
    const evidence = validateGeneratedEvidence(result.hits, generated);
    if (evidence.kind === "valid") {
      const wrongLanguage = [generated.answer, generated.correction ?? ""].some(part => {
        let prose = part;
        for (const { quote } of generated.evidence) prose = prose.replaceAll(quote, "");
        const detected = replyLanguage(prose);
        return language && detected && detected !== language;
      });
      if (wrongLanguage && !repairedLanguage) {
        repairedLanguage = true;
        generated = await generateFor(question);
        throwIfCancelled(input.signal);
        if (generated.status === "out_of_scope") return refuse("model_refusal", generated);
        continue;
      }
      if (wrongLanguage) {
        input.onDiagnostic?.({ outcome: "invalid_output", candidate: generated });
        throw new InvalidOutput("Generated explanation uses the wrong language");
      }
      input.onDiagnostic?.({ outcome: "answered", candidate: generated });
      return {
        courseId,
        question,
        status: "answered",
        answer: generated.correction?.trim()
          ? `${generated.correction.trim()}\n\n${generated.answer.trim()}`
          : generated.answer.trim(),
        citations: evidence.citations,
      };
    }
    if (
      evidence.kind !== "quote_mismatch" ||
      repairedQuote ||
      question.length + QUOTE_REPAIR_HINT.length > MAX_QUESTION_CHARACTERS
    )
      return refuse("invalid_evidence", generated);

    repairedQuote = true;
    generated = await generateFor(question + QUOTE_REPAIR_HINT);
    throwIfCancelled(input.signal);
    if (generated.status === "out_of_scope")
      return refuse("model_refusal", generated);
  }
}

type GeneratedEvidenceValidation =
  | { kind: "valid"; citations: Citation[] }
  | { kind: "invalid" | "quote_mismatch" };

function validateGeneratedEvidence(
  hits: readonly RetrievedChunk[],
  generated: GeneratedAnswer,
): GeneratedEvidenceValidation {
  const citations = verifiedCitations(hits, generated.citedChunkIds);
  if (
    !citations ||
    !Array.isArray(generated.evidence) ||
    generated.evidence.length === 0 ||
    generated.evidence.length > 100 ||
    generated.evidence.some(
      (item) => !item || !citations.some((c) => c.chunkId === item.chunkId),
    )
  )
    return { kind: "invalid" };
  for (const citation of citations) {
    const evidence = generated.evidence.filter(
      (item) => item.chunkId === citation.chunkId,
    );
    const source = hits.find((hit) => hit.id === citation.chunkId);
    if (
      !source ||
      evidence.length === 0 ||
      evidence.some(
        (item) =>
          typeof item.quote !== "string" ||
          !item.quote.trim() ||
          item.quote.length > 1000
      )
    )
      return { kind: "invalid" };
    if (evidence.some((item) => !source.text.includes(item.quote)))
      return { kind: "quote_mismatch" };
    const quotes = [...new Set(evidence.map((item) => item.quote))];
    citation.snippet = quotes[0];
    if (quotes.length > 1) citation.quotes = quotes;
  }
  return { kind: "valid", citations };
}
export function verifiedCitations(
  hits: readonly RetrievedChunk[],
  claimedIds: readonly string[],
): Citation[] | null {
  if (
    !Array.isArray(claimedIds) ||
    claimedIds.length === 0 ||
    claimedIds.some((id) => typeof id !== "string")
  )
    return null;
  const byId = new Map(hits.map((hit) => [hit.id, hit]));
  const citations: Citation[] = [];
  for (const id of new Set(claimedIds)) {
    const hit = byId.get(id);
    if (!hit) return null;
    try {
      citations.push({
        chunkId: id,
        courseId: validateExternalId(hit.courseId),
        chapterId: validateExternalId(hit.chapterId),
        lessonId: validateExternalId(hit.lessonId),
        materialId: validateExternalId(hit.materialId),
        versionKey: validateText(hit.versionKey, "source version"),
        fileName: hit.fileName,
        headingPath: hit.headingPath,
        snippet: validateText(hit.text, "source text").slice(0, 500),
        materialTitle: validateText(hit.materialTitle, "material title"),
        ...(hit.location ? { location: { ...hit.location } } : {}),
      });
    } catch (error) {
      if (error instanceof InvalidInput) return null;
      throw error;
    }
  }
  return citations;
}

import type { CourseAnswer } from "../services/answerService.ts";
import type { RetrievedChunk } from "../domain/retrieval.ts";

export function verifyCitations(
  result: CourseAnswer,
  hits: readonly RetrievedChunk[],
): boolean {
  if (result.status === "answered" && result.citations.length === 0)
    return false;
  if (result.status === "out_of_scope" && result.citations.length !== 0)
    return false;
  return result.citations.every((citation) => {
    const hit = hits.find((hit) => hit.id === citation.chunkId);
    return (
      hit !== undefined &&
      citation.courseId === result.courseId &&
      citation.courseId === hit.courseId &&
      citation.chapterId === hit.chapterId &&
      citation.lessonId === hit.lessonId &&
      citation.materialId === hit.materialId &&
      citation.versionKey === hit.versionKey &&
      !!citation.snippet.trim() &&
      hit.text.includes(citation.snippet) &&
      (citation.quotes === undefined ||
        (Array.isArray(citation.quotes) &&
          citation.quotes.length > 0 &&
          citation.quotes[0] === citation.snippet &&
          citation.quotes.every(
            (quote) =>
              typeof quote === "string" &&
              !!quote.trim() &&
              hit.text.includes(quote),
          )))
    );
  });
}

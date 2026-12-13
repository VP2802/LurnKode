import { expect, test } from "bun:test";
import {
  buildJudgeRequestBody,
  parseJudgeResponse,
} from "../src/evaluation/judge.ts";

test("judge request asks Gemini to return the required binary grade schema", () => {
  const body = buildJudgeRequestBody("rubric", { question: "Why?" });

  expect(body).toMatchObject({
    systemInstruction: { parts: [{ text: "rubric" }] },
    contents: [{ parts: [{ text: '{"question":"Why?"}' }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          correctness: { type: "integer", enum: [0, 1] },
          faithfulness: { type: "integer", enum: [0, 1] },
          relevance: { type: "integer", enum: [0, 1] },
          completeness: { type: "integer", enum: [0, 1] },
          notes: { type: "string" },
        },
        required: [
          "correctness",
          "faithfulness",
          "relevance",
          "completeness",
          "notes",
        ],
      },
    },
  });
});

test("judge parser accepts a complete binary grade", () => {
  const grade = {
    correctness: 1,
    faithfulness: 0,
    relevance: 1,
    completeness: 0,
    notes: "Some claims lack support.",
  } as const;

  expect(parseJudgeResponse(JSON.stringify(grade))).toEqual(grade);
});

test("judge parser identifies fields that do not match the binary grade contract", () => {
  expect(() =>
    parseJudgeResponse(
      JSON.stringify({
        correctness: true,
        faithfulness: 1,
        relevance: 1,
        completeness: 1,
        notes: "Looks correct.",
      }),
    ),
  ).toThrow("correctness");
});

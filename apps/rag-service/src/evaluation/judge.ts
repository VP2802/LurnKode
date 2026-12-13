export type JudgeScore = 0 | 1;

export interface JudgeGrade {
  correctness: JudgeScore;
  faithfulness: JudgeScore;
  relevance: JudgeScore;
  completeness: JudgeScore;
  notes: string;
}

const JUDGE_RESPONSE_SCHEMA = {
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
};

export function buildJudgeRequestBody(rubric: string, data: object) {
  return {
    systemInstruction: { parts: [{ text: rubric }] },
    contents: [{ parts: [{ text: JSON.stringify(data) }] }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseJsonSchema: JUDGE_RESPONSE_SCHEMA,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isJudgeScore(value: unknown): value is JudgeScore {
  return value === 0 || value === 1;
}

export function isJudgeGrade(value: unknown): value is JudgeGrade {
  return (
    isRecord(value) &&
    isJudgeScore(value.correctness) &&
    isJudgeScore(value.faithfulness) &&
    isJudgeScore(value.relevance) &&
    isJudgeScore(value.completeness) &&
    typeof value.notes === "string"
  );
}

function describeType(value: unknown): string {
  if (value === undefined) return "missing";
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function parseJudgeResponse(text: string): JudgeGrade {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Invalid judge response: expected JSON");
  }
  if (!isRecord(value))
    throw new Error("Invalid judge response: expected an object");
  if (isJudgeGrade(value)) return value;

  const invalidFields = (
    [
      ["correctness", value.correctness],
      ["faithfulness", value.faithfulness],
      ["relevance", value.relevance],
      ["completeness", value.completeness],
    ] as const
  )
    .filter(([, score]) => !isJudgeScore(score))
    .map(([name, score]) => `${name} (${describeType(score)})`);
  if (typeof value.notes !== "string")
    invalidFields.push(`notes (${describeType(value.notes)})`);
  if (invalidFields.length)
    throw new Error(
      `Invalid judge response fields: ${invalidFields.join(", ")}`,
    );
  throw new Error("Invalid judge response");
}

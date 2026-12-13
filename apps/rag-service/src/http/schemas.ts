import { t } from "elysia";
import { MAX_PAGE_SIZE } from "../services/pagination.ts";
import { MAX_QUESTION_CHARACTERS } from "../services/retrievalService.ts";

export const questionTextSchema = t.String({
  minLength: 1,
  maxLength: MAX_QUESTION_CHARACTERS,
});

export const paginationSchema = t.Object(
  {
    limit: t.Optional(
      t.Numeric({ minimum: 1, maximum: MAX_PAGE_SIZE, multipleOf: 1 }),
    ),
    offset: t.Optional(
      t.Numeric({
        minimum: 0,
        maximum: Number.MAX_SAFE_INTEGER,
        multipleOf: 1,
      }),
    ),
  },
  { additionalProperties: false },
);

export const questionSchema = t.Object(
  { question: questionTextSchema },
  { additionalProperties: false },
);
export const feedbackSchema = t.Object(
  {
    rating: t.Union([t.Literal("helpful"), t.Literal("unhelpful")]),
  },
  { additionalProperties: false },
);

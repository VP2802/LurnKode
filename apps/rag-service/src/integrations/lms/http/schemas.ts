import { t } from "elysia";
import { questionTextSchema } from "../../../http/schemas.ts";

const courseId = t.String({ format: "uuid" });

export const createConversationSchema = t.Object(
  {
    courseId,
    title: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
  },
  { additionalProperties: false },
);

export const courseQuestionSchema = t.Object(
  { courseId, question: questionTextSchema },
  { additionalProperties: false },
);

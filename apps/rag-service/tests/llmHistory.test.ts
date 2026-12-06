import { expect, test } from "bun:test";
import { GeminiLlmAdapter } from "../src/infra/llm/llmAdapter.ts";
import { toHttpFailure } from "../src/http/errors.ts";
import { ProviderFailure, RequestCancelled } from "../src/domain/errors.ts";

test("Gemini receives dialogue separately from current evidence and preserves the follow-up question", async () => {
  let payload: any;
  const adapter = new GeminiLlmAdapter(
    { apiKey: "test-only" },
    async (_, init) => {
      payload = JSON.parse(String(init.body));
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    status: "out_of_scope",
                    answer: "",
                    evidence: [],
                  }),
                },
              ],
            },
          },
        ],
      });
    },
  );
  const history = [
    { role: "user" as const, content: "Old topic" },
    { role: "assistant" as const, content: "Old answer" },
  ];
  await adapter.generate({
    question: "Why?",
    history,
    contexts: [{ id: "current", text: "Current evidence" } as any],
  });
  const data = JSON.parse(payload.contents[0].parts[0].text);
  expect(data).toEqual({
    question: "Why?",
    history,
    sources: [{ chunkId: "current", text: "Current evidence" }],
  });
  expect(payload.systemInstruction.parts[0].text).toContain("never evidence");
  expect(payload.systemInstruction.parts[0].text).toContain("trace the visible code");
});

test("HTTP errors distinguish rate limits, timeouts and cancellation", () => {
  expect(
    toHttpFailure(new ProviderFailure("rate_limited", 1, 60000), ""),
  ).toMatchObject({
    status: 429,
    code: "MODEL_RATE_LIMITED",
    retryAfterMs: 60000,
  });
  expect(toHttpFailure(new ProviderFailure("timeout", 1), "").status).toBe(504);
  expect(toHttpFailure(new RequestCancelled(), "").status).toBe(499);
});

test("Vietnamese course overview requests explicitly ask Gemini for a Vietnamese study guide", async () => {
  let instruction = "";
  const adapter = new GeminiLlmAdapter({ apiKey: "test-only" }, async (_, init) => {
    instruction = JSON.parse(String(init.body)).systemInstruction.parts[0].text;
    return Response.json({candidates:[{finishReason:"STOP", content:{parts:[{text:JSON.stringify({status:"out_of_scope",answer:"",evidence:[]})}]}}]});
  });
  await adapter.generate({question:"Tổng hợp kiến thức môn học", contexts:[{id:"one",text:"def merge(): pass"} as any]});
  expect(instruction).toContain("Write the course overview in Vietnamese");
});

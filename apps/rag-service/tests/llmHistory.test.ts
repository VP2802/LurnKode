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
    selectedMaterialTitle: "Course example",
    history,
    contexts: [{ id: "current", materialTitle: "Course example", text: "Current evidence" } as any],
  });
  const [metadata, source, prompt] = payload.contents[0].parts;
  expect(Object.keys(payload.generationConfig.responseJsonSchema.properties)).toEqual(["interpretation", "correction", "evidence", "answer", "status"]);
  expect(JSON.parse(metadata.text)).toEqual({
    selectedMaterialTitle: "Course example",
    history,

  });
  expect(source.text).toContain('{"chunkId":"1","title":"Course example"}\nCurrent evidence');
  expect(prompt.text).toBe("Student question:\nWhy?");
  expect(payload.systemInstruction.parts[0].text).toContain("language of the current question");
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
  await adapter.generate({replyLanguage:"vi", question:"Tổng hợp kiến thức môn học", contexts:[{id:"one",text:"def merge(): pass"} as any]});
  expect(instruction).toContain("explanatory prose and corrections in Vietnamese");
  expect(instruction).toContain("same language as the current question for the course overview");
});

test("Gemini citation labels resolve only within the supplied request", async () => {
  let label = "2";
  const adapter = new GeminiLlmAdapter({ apiKey: "test-only" }, async () =>
    Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({
      status: "answered", answer: "The second example.", evidence: [{ chunkId: label, quote: "Second" }],
    }) }] } }] }));
  const input = { question: "Which example?", contexts: [
    { id: "first-source", text: "First" }, { id: "second-source", text: "Second" },
  ] as any };
  const answer = await adapter.generate(input);
  expect(answer.citedChunkIds).toEqual(["second-source"]);
  expect(answer.evidence).toEqual([{ chunkId: "second-source", quote: "Second" }]);
  label = "3";
  await expect(adapter.generate(input)).rejects.toThrow("unknown course source");
});

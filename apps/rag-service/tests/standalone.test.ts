import type { LLMProvider } from "../src/services/ports/llmProvider.ts";
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadStandaloneRag } from "../src/standalone/rag.ts";
import { defaultRagConfig } from "../src/config.ts";
const id = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const corpus = [
  {
    materialId: id,
    courseId: id,
    title: "Variables",
    textContent: "# Variables\n\nAssignment binds a name to an object.",
  },
];
const config = {
  ...defaultRagConfig(),
  embeddingDim: 3,
  embeddingModel: "fixture",
  embeddingTaskFormatVersion: "fixture",
};

test("standalone builds, answers with citations, and reopens its local index without external services", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-standalone-"));
  let documentCalls = 0;
  const embeddings = {
    embed: async (texts: readonly string[], purpose?: string) => {
      if (purpose === "document") documentCalls += texts.length;
      return texts.map(() => [1, 0, 0]);
    },
  };
  const generator = {
    generate: async (input: Parameters<LLMProvider["generate"]>[0]) => ({
      status: "answered" as const,
      answer: "Assignment binds a name to an object.",
      citedChunkIds: [input.contexts[0].id],
      evidence: [
        {
          chunkId: input.contexts[0].id,
          quote: "Assignment binds a name to an object.",
        },
      ],
    }),
  };
  try {
    const options = {
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings,
      generator,
    };
    const rag = await loadStandaloneRag(options);
    const answer = await rag.answer("What is assignment?", id);
    expect(answer.status).toBe("answered");
    expect(answer.citations[0].materialId).toBe(id);
    expect(documentCalls).toBe(1);
    const reopened = await loadStandaloneRag(options);
    expect(reopened.indexedChunks).toBe(1);
    expect(documentCalls).toBe(1);
    const ranked = await reopened.retrieve("What is assignment?", id, -1);
    expect(ranked.hits[0].score).toBeCloseTo(1);
    await expect(reopened.answer("Question", other)).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("rebuilding from a smaller corpus removes old documents from retrieval", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-rebuild-"));
  const embeddings = {
    embed: async (texts: readonly string[]) => texts.map(() => [1, 0, 0]),
  };
  const generator = {
    generate: async () => {
      throw new Error("not needed");
    },
  };
  try {
    const options = {
      corpus: [...corpus, { ...corpus[0], materialId: other, title: "Other" }],
      config,
      indexPath: join(dir, "index.json"),
      embeddings,
      generator,
    };
    await loadStandaloneRag(options);
    const rag = await loadStandaloneRag({ ...options, corpus });
    expect(
      (await rag.retrieve("Question", id, -1)).hits.map((h) => h.materialId),
    ).toEqual([id]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("an empty local search refuses without generation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-refusal-"));
  let generated = false;
  const embeddings = {
    embed: async (texts: readonly string[], purpose?: string) =>
      texts.map(() => (purpose === "query" ? [0, 1, 0] : [1, 0, 0])),
  };
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings,
      generator: {
        generate: async () => {
          generated = true;
          throw new Error("not allowed");
        },
      },
    });
    expect((await rag.answer("Unrelated question", id)).status).toBe(
      "out_of_scope",
    );
    expect(generated).toBe(false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("standalone dataset check runs with all integration configuration absent", async () => {
  const serviceRoot = new URL("../", import.meta.url);
  const child = Bun.spawn(
    [process.execPath, "scripts/standalone.ts", "--check"],
    {
      cwd: serviceRoot.pathname,
      env: {
        ...process.env,
        GEMINI_API_KEY: "",
        M1_ACCESS_TOKEN: "",
        M2_BASE_URL: "",
        M2_INTERNAL_SERVICE_KEY: "",
        M4_DATABASE_URL: "",
        NODE_ENV: "test",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const output = await new Response(child.stdout).text();
  expect(await child.exited).toBe(0);
  expect(JSON.parse(output)).toMatchObject({
    mode: "standalone",
    documents: 8,
    chunks: 8,
    cases: 12,
    modelCalls: 0,
  });
});

test("standalone HTTP asks without learner tokens and remains collection-scoped", async () => {
  const { createStandaloneApp } = await import("../src/http/app.ts");
  const { SqliteConversationRepository } =
    await import("../src/infra/conversations/sqliteConversationRepository.ts");
  const repository = new SqliteConversationRepository(":memory:");
  const dir = await mkdtemp(join(tmpdir(), "rag-http-"));
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings: {
        embed: async (texts: readonly string[]) => texts.map(() => [1, 0, 0]),
      },
      generator: {
        generate: async (input) => ({
          status: "answered",
          answer: "Assignment binds a name to an object.",
          citedChunkIds: [input.contexts[0].id],
          evidence: [
            {
              chunkId: input.contexts[0].id,
              quote: "Assignment binds a name to an object.",
            },
          ],
        }),
      },
    });
    const app = createStandaloneApp(rag, rag.createChatSession(repository));
    const ask = (body: unknown) =>
      app.handle(
        new Request("http://localhost/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    expect(
      (await app.handle(new Request("http://localhost/health"))).status,
    ).toBe(200);
    const response = await ask({ question: "Explain assignment" });
    expect(response.status).toBe(200);
    expect((await response.json()).data.status).toBe("answered");
    expect(
      (await ask({ question: "Explain", collectionId: other })).status,
    ).toBe(403);
    expect((await ask({ question: "Explain", learnerId: id })).status).toBe(
      422,
    );
  } finally {
    repository.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("standalone conversations, history, feedback and saved sources work through SQLite without M1/M2", async () => {
  const { createStandaloneApp } = await import("../src/http/app.ts");
  const { SqliteConversationRepository } =
    await import("../src/infra/conversations/sqliteConversationRepository.ts");
  const dir = await mkdtemp(join(tmpdir(), "rag-local-chat-"));
  const repository = new SqliteConversationRepository(
    join(dir, "history.sqlite"),
  );
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings: {
        embed: async (texts: readonly string[]) => texts.map(() => [1, 0, 0]),
      },
      generator: {
        generate: async (input) => ({
          status: "answered",
          answer: "Assignment binds a name to an object.",
          citedChunkIds: [input.contexts[0].id],
          evidence: [
            {
              chunkId: input.contexts[0].id,
              quote: "Assignment binds a name to an object.",
            },
          ],
        }),
      },
    });
    const app = createStandaloneApp(rag, rag.createChatSession(repository));
    const request = (path: string, method = "GET", body?: unknown) =>
      app.handle(
        new Request("http://localhost" + path, {
          method,
          headers: { "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
    const created = await request("/conversations", "POST", {
      title: "Variables",
    });
    expect(created.status).toBe(201);
    const conversationId = (await created.json()).data.id;
    const reply = await request(
      `/conversations/${conversationId}/messages`,
      "POST",
      { question: "What is assignment?" },
    );
    expect(reply.status).toBe(200);
    const result = (await reply.json()).data;
    const messageId = result.message.id;
    expect(
      (
        await request(`/messages/${messageId}/feedback`, "PUT", {
          rating: "helpful",
        })
      ).status,
    ).toBe(200);
    const history = (
      await (await request(`/conversations/${conversationId}/messages`)).json()
    ).data;
    expect(history.map((m: { role: string }) => m.role)).toEqual([
      "user",
      "assistant",
    ]);
    expect(history[1].rating).toBe("helpful");
    const source = await request(
      `/messages/${messageId}/source?chunkId=${encodeURIComponent(result.citations[0].chunkId)}`,
    );
    expect(source.status).toBe(200);
    expect((await source.json()).data.text).toContain(
      "Assignment binds a name",
    );
    expect(
      (await request(`/messages/${messageId}/source?chunkId=not-cited`)).status,
    ).toBe(404);
    expect(
      (
        await request("/conversations", "POST", {
          title: "Test",
          learnerId: other,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(`/messages/${history[0].id}/feedback`, "PUT", {
          rating: "helpful",
        })
      ).status,
    ).toBe(404);
    expect(
      (await request(`/conversations/${conversationId}`, "DELETE")).status,
    ).toBe(200);
    expect(
      (await request(`/conversations/${conversationId}/messages`)).status,
    ).toBe(404);
  } finally {
    repository.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("a corrupt index does not silently trigger paid re-embedding", async () => {
  const { writeFile } = await import("node:fs/promises");
  const dir = await mkdtemp(join(tmpdir(), "rag-corrupt-"));
  let calls = 0;
  try {
    const path = join(dir, "index.json");
    await writeFile(path, "null");
    await expect(
      loadStandaloneRag({
        corpus,
        config,
        indexPath: path,
        embeddings: {
          embed: async () => {
            calls++;
            return [[1, 0, 0]];
          },
        },
        generator: {
          generate: async () => {
            throw new Error("unused");
          },
        },
      }),
    ).rejects.toThrow("Invalid local index");
    expect(calls).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("follow-up uses saved context, retrieves the old topic and persists only the original question", async () => {
  const { SqliteConversationRepository } =
    await import("../src/infra/conversations/sqliteConversationRepository.ts");
  const dir = await mkdtemp(join(tmpdir(), "rag-multiturn-"));
  const repository = new SqliteConversationRepository(":memory:");
  const queries: string[] = [];
  const requests: Parameters<LLMProvider["generate"]>[0][] = [];
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings: {
        embed: async (texts, purpose) => {
          if (purpose === "query") queries.push(...texts);
          return texts.map(() => [1, 0, 0]);
        },
      },
      generator: {
        generate: async (input) => {
          requests.push(input);
          return {
            status: "answered",
            answer: "Assignment binds a name to an object.",
            citedChunkIds: [input.contexts[0].id],
            evidence: [
              {
                chunkId: input.contexts[0].id,
                quote: "Assignment binds a name to an object.",
              },
            ],
          };
        },
      },
    });
    const session = rag.createChatSession(repository);
    const c = await session.chat.createConversation(
      session.learnerId,
      id,
      null,
    );
    await session.chat.answerQuestion({
      learnerId: session.learnerId,
      conversationId: c.id,
      question: "Explain assignment in snippet example-1",
    });
    await session.chat.answerQuestion({
      learnerId: session.learnerId,
      conversationId: c.id,
      question: "Why does it do that?",
    });
    expect(queries[1]).toContain("example-1");
    expect(requests[1].question).toBe("Why does it do that?");
    expect(requests[1].history?.map((t) => t.role)).toEqual([
      "user",
      "assistant",
    ]);
    const rows = await repository.listMessages(c.id);
    expect(rows[2].content).toBe("Why does it do that?");
    expect(requests[1].contexts[0].id).toBe(requests[0].contexts[0].id);
  } finally {
    repository.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("cancelling generation leaves no partially saved exchange", async () => {
  const { SqliteConversationRepository } =
    await import("../src/infra/conversations/sqliteConversationRepository.ts");
  const { RequestCancelled } = await import("../src/domain/errors.ts");
  const dir = await mkdtemp(join(tmpdir(), "rag-cancel-"));
  const repository = new SqliteConversationRepository(":memory:");
  const controller = new AbortController();
  let started!: () => void;
  const ready = new Promise<void>((resolve) => {
    started = resolve;
  });
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings: { embed: async (texts) => texts.map(() => [1, 0, 0]) },
      generator: {
        generate: async (_input, options) =>
          new Promise((_resolve, reject) => {
            started();
            options!.signal!.addEventListener(
              "abort",
              () => reject(new RequestCancelled()),
              { once: true },
            );
          }),
      },
    });
    const session = rag.createChatSession(repository);
    const c = await session.chat.createConversation(
      session.learnerId,
      id,
      null,
    );
    const pending = session.chat.answerQuestion({
      learnerId: session.learnerId,
      conversationId: c.id,
      question: "Explain",
      signal: controller.signal,
    });
    await ready;
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(RequestCancelled);
    expect(await repository.listMessages(c.id)).toEqual([]);
  } finally {
    repository.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("standalone evaluation forwards answer diagnostics without putting them in public answers", async () => {
  const dir = await mkdtemp(join(tmpdir(), "rag-diagnostics-"));
  try {
    const rag = await loadStandaloneRag({
      corpus,
      config,
      indexPath: join(dir, "index.json"),
      embeddings: { embed: async (texts) => texts.map(() => [1, 0, 0]) },
      generator: {
        generate: async (input) => ({
          status: "answered",
          answer: "Assignment binds a name.",
          citedChunkIds: [input.contexts[0].id],
          evidence: [
            {
              chunkId: input.contexts[0].id,
              quote: "Assignment binds a name to an object.",
            },
          ],
        }),
      },
    });
    const diagnostics: import("../src/services/answerService.ts").AnswerDiagnostic[] =
      [];
    const answer = await rag.answerRetrieved(
      await rag.retrieve("Explain assignment", id),
      undefined,
      (event) => diagnostics.push(event),
    );
    expect(diagnostics[0].outcome).toBe("answered");
    expect(diagnostics[0].candidate?.evidence[0].quote).toBe(
      "Assignment binds a name to an object.",
    );
    expect(answer).not.toHaveProperty("diagnostic");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

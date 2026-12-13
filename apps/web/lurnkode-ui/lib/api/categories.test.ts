import { afterEach, describe, expect, it, mock } from "bun:test";
import { categoriesApi } from "./categories";

describe("api/categories", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("lists, creates, renames, and deletes categories via /api/v1/categories", async () => {
    const requests: Array<{ url: string; method: string; body?: string }> = [];

    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      requests.push({
        url: String(input),
        method,
        body: typeof init?.body === "string" ? init.body : undefined,
      });

      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (method === "GET") {
        return new Response(
          JSON.stringify({
            data: [{ id: "cat-1", name: "Algorithms", createdAt: "2026-01-01T00:00:00Z" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          data: { id: "cat-1", name: "Updated", createdAt: "2026-01-01T00:00:00Z" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const list = await categoriesApi.list();
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Algorithms");

    await categoriesApi.create("Systems");
    await categoriesApi.rename("cat-1", "Updated");
    await categoriesApi.delete("cat-1");

    expect(requests).toEqual([
      { url: "/api/backend/api/v1/categories", method: "GET", body: undefined },
      {
        url: "/api/backend/api/v1/categories",
        method: "POST",
        body: JSON.stringify({ name: "Systems" }),
      },
      {
        url: "/api/backend/api/v1/categories/cat-1",
        method: "PATCH",
        body: JSON.stringify({ name: "Updated" }),
      },
      {
        url: "/api/backend/api/v1/categories/cat-1",
        method: "DELETE",
        body: undefined,
      },
    ]);
  });
});

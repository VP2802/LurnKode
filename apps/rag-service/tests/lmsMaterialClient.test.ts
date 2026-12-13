import { expect, test } from "bun:test";
import { LmsMaterialClient } from "../src/integrations/lms/clients/lmsMaterialClient.ts";

const id = "00000000-0000-4000-8000-000000000001";
const row = {
  materialId: id,
  courseId: id,
  chapterId: id,
  lessonId: id,
  title: "Variables",
  textContent: "# Variables\nA name refers to an object.",
};
function client(payload: unknown, status = 200) {
  return new LmsMaterialClient(
    { baseUrl: "http://m2:8000", internalKey: "secret" },
    async (url, init) => {
      expect(url).toBe("http://m2:8000/internal/rag-materials");
      expect(new Headers(init.headers).get("x-internal-service-key")).toBe(
        "secret",
      );
      return Response.json(payload, { status });
    },
  );
}
test("uses M2's existing eligible-material export without requiring a new route", async () => {
  expect(
    await client({ success: true, data: [row] }).getMaterial(id),
  ).toMatchObject({
    id,
    type: "markdown",
    courseStatus: "published",
    isRagSource: true,
    contentUrl: null,
  });
});
test("absence in a successful complete export deactivates the requested material", async () => {
  expect(await client({ success: true, data: [] }).getMaterial(id)).toBeNull();
});
test("failed or malformed exports never mean material withdrawal", async () => {
  for (const [payload, status] of [
    [{ success: false }, 404],
    [{ success: true, data: {} }, 200],
    [{ success: true, data: [{ ...row, lessonId: null }] }, 200],
    [{ success: true, data: [row, row] }, 200],
  ] as const) {
    await expect(client(payload, status).getMaterial(id)).rejects.toThrow();
  }
});

test("the legacy material client path reads the current M2 list export", async () => {
  const { LmsMaterialClient: LegacyClient } = await import("../src/infra/clients/lmsMaterialClient.ts");
  let path: string | undefined;
  const legacy = new LegacyClient({ baseUrl: "http://m2:8000", internalKey: "secret" }, async (url) => {
    path = new URL(url).pathname;
    return Response.json({ success: true, data: [row] });
  });
  const material = await legacy.getMaterial(id);
  expect(path).toBe("/internal/rag-materials");
  expect(material?.textContent).toBe(row.textContent);
});

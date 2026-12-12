import { expect, test } from "bun:test";
import { connectPgvectorStore } from "../src/integrations/lms/vector/connection";
import { PgVectorStore } from "../src/integrations/lms/vector/pgvectorStore.ts";
import { embeddingConfig } from "../src/config.ts";
import type { IndexedChunk } from "../src/domain/chunk";

const url = process.env.RAG_TEST_DATABASE_URL;
test.skipIf(!url)("identical vectors stay in course; only the active revision is searchable and history survives withdrawal", async () => {
  const target = new URL(url!);
  if (target.pathname !== "/m4_rag_demo" || target.hostname !== "127.0.0.1" || target.port !== "55435")
    throw new Error("Expected local disposable pgvector database");
  const connection = connectPgvectorStore(url!);
  const {store} = connection;
  const embedding = Array(768).fill(0);
  embedding[0]=1;
  function chunk(): IndexedChunk {
    return {id:crypto.randomUUID(), materialId:crypto.randomUUID(), courseId:crypto.randomUUID(),
      chapterId:crypto.randomUUID(), lessonId:crypto.randomUUID(), versionKey:"v1", text:"original", ordinal:0,
      startOffset:0,endOffset:8, headingPath:"", embedding, materialTitle:"Lesson",fileName:null};
  }
  const source=chunk(), other=chunk();
  const updated={...source,id:crypto.randomUUID(),text:"revision",versionKey:"v2"};
  const search=async ()=>(await store.search({courseId:source.courseId,vector:embedding,topK:5,minScore:0})).map(hit=>hit.id);
  try {
    for (const row of [source,other]) await store.activateVersion(row.materialId,row.versionKey,[row],0);
    expect(await search()).toEqual([source.id]);
    const overview = async () => (await store.courseOverview(source.courseId, 12)).map(hit => hit.id);
    const named = async () => (await store.materials.chunks(source.courseId, source.materialId, 5)).map(c => c.id);
    expect(await named()).toEqual([source.id]);
    expect(await store.materials.chunks(other.courseId, source.materialId, 5)).toEqual([]);
    expect(await overview()).toEqual([source.id]);
    const otherProfile = new PgVectorStore(connection.database, {
      ...embeddingConfig,
      taskFormatVersion: "other-format",
    });
    expect(await otherProfile.courseOverview(source.courseId, 12)).toEqual([]);
    await store.activateVersion(source.materialId,"v2",[updated],1);
    expect(await search()).toEqual([updated.id]);
    expect(await named()).toEqual([updated.id]);
    expect(await overview()).toEqual([updated.id]);
    await store.deactivateMaterial(source.materialId,2);
    expect(await search()).toEqual([]);
    expect(await named()).toEqual([]);
    expect(await store.materials.list(source.courseId)).toEqual([]);
    expect(await overview()).toEqual([]);
    expect((await store.getChunkById(source.id))?.text).toBe("original");
  } finally { await connection.close(); }
});

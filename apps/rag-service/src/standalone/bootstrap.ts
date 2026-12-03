import { createStandaloneRuntime } from "./runtime.ts";
import { startStandaloneServer } from "../http/server.ts";

interface ServerOptions {
  port: number;
  corpusPath?: string;
  dataDir?: string;
}

/** Shared server startup for the HTTP entrypoint and CLI --serve mode. */
export async function bootstrapStandaloneServer(options: ServerOptions) {
  if (process.env.NODE_ENV === "production")
    throw new Error("Standalone is a local single-user tool");
  const runtime = await createStandaloneRuntime({
    corpusPath: options.corpusPath,
    dataDir: options.dataDir,
    providerMaxAttempts: 2,
  });
  try {
    console.log(
      `Standalone: ${runtime.rag.indexedChunks} chunks; local index ready`,
    );
    return startStandaloneServer(runtime, options.port);
  } catch (error) {
    runtime.close();
    throw error;
  }
}

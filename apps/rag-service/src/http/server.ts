import { createStandaloneApp } from "./app.ts";
import type { createStandaloneRuntime } from "../standalone/runtime.ts";

export function startStandaloneServer(
  runtime: Awaited<ReturnType<typeof createStandaloneRuntime>>,
  port: number,
) {
  const app = createStandaloneApp(runtime.rag, runtime.session).listen({
    hostname: "127.0.0.1",
    port,
    maxRequestBodySize: 16384,
  });
  console.log(
    `Standalone RAG: http://127.0.0.1:${port} | /ask | /conversations | /health`,
  );
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    try {
      await app.stop();
    } finally {
      runtime.close();
    }
  }
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => {
      void stop().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  return { app, stop };
}

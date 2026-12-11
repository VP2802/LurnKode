import { runStandaloneCli } from "../src/cli/run.ts";

runStandaloneCli(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : "Standalone failed");
  process.exitCode = 1;
});

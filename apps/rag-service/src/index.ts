import { parseStandaloneOptions } from "./cli/options.ts";
import { HELP } from "./cli/help.ts";
import { bootstrapStandaloneServer } from "./standalone/bootstrap.ts";

async function main() {
  const options = parseStandaloneOptions(["--serve", ...process.argv.slice(2)]);
  if (options.mode === "help") {
    console.log(HELP);
    return;
  }
  await bootstrapStandaloneServer(options);
}

main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Standalone startup failed",
  );
  process.exitCode = 1;
});

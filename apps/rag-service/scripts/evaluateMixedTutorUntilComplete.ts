import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const maxResumes = 5;
const outputSuffixes = [
  ".traces.json",
  ".report.json",
  ".review-template.json",
];

type EvaluationReport = {
  calibrationResults: { complete: boolean };
  testResults: { complete: boolean };
};
type RunCommand = (args: string[]) => Promise<number>;

function isCompletionResult(
  value: unknown,
): value is { complete: boolean } {
  return (
    !!value &&
    typeof value === "object" &&
    "complete" in value &&
    typeof value.complete === "boolean"
  );
}

function runBunCommand(args: string[]): Promise<number> {
  return new Promise((resolveExitCode, reject) => {
    const child = spawn("bun", args, { cwd: appDir, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => resolveExitCode(code ?? 1));
  });
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "ENOENT"
    )
      return false;
    throw error;
  }
}

function parseReport(value: unknown): EvaluationReport {
  if (
    !value ||
    typeof value !== "object" ||
    !("calibrationResults" in value) ||
    !("testResults" in value)
  )
    throw new Error("Evaluation report has an invalid shape");
  const { calibrationResults, testResults } = value;
  if (!isCompletionResult(calibrationResults) || !isCompletionResult(testResults))
    throw new Error("Evaluation report has an invalid completion status");
  return { calibrationResults, testResults };
}

async function ensureOutputsDoNotExist(basePrefix: string): Promise<void> {
  for (let index = 0; index <= maxResumes; index++) {
    const prefix = index === 0 ? basePrefix : `${basePrefix}-resume-${index}`;
    for (const suffix of outputSuffixes) {
      const path = `${prefix}${suffix}`;
      if (await exists(path))
        throw new Error(`Refusing to overwrite existing evaluation output: ${path}`);
    }
  }
}

export async function runMixedTutorUntilComplete(
  outPrefix: string,
  runCommand: RunCommand = runBunCommand,
): Promise<string> {
  if (!outPrefix.trim()) throw new Error("An --out prefix is required");
  const basePrefix = resolve(appDir, outPrefix);
  await ensureOutputsDoNotExist(basePrefix);

  let resumeTrace: string | undefined;
  for (let resumeCount = 0; resumeCount <= maxResumes; resumeCount++) {
    const prefix =
      resumeCount === 0 ? basePrefix : `${basePrefix}-resume-${resumeCount}`;
    const tracePath = `${prefix}.traces.json`;
    const args = [
      "run",
      "rag:eval",
      "--corpus",
      "datasets/mixed-tutor-v1/corpus.json",
      "--dataset",
      "datasets/mixed-tutor-v2/dataset.json",
      ...(resumeTrace ? ["--resume", resumeTrace] : []),
      "--out",
      prefix,
    ];
    const exitCode = await runCommand(args);
    const reportPath = `${prefix}.report.json`;
    if (!(await exists(reportPath)))
      throw new Error(
        `Evaluation exited with code ${exitCode} without writing a report: ${reportPath}`,
      );
    const report = parseReport(JSON.parse(await readFile(reportPath, "utf8")));
    if (report.calibrationResults.complete && report.testResults.complete) {
      console.log(`Mixed evaluation complete: ${reportPath}`);
      return prefix;
    }
    if (!(await exists(tracePath)))
      throw new Error(
        `Evaluation is incomplete and has no trace to resume: ${tracePath}`,
      );
    if (resumeCount === maxResumes)
      throw new Error(
        `Maximum resume attempts reached. Latest trace: ${tracePath}`,
      );

    console.error(
      `Evaluation incomplete (exit code ${exitCode}); resuming from ${tracePath} (${resumeCount + 1}/${maxResumes})`,
    );
    resumeTrace = tracePath;
  }
  throw new Error("Evaluation ended without a completion report");
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "--help") {
    console.log(
      "Usage: bun run rag:eval:mixed:until-complete --out <unique-output-prefix>",
    );
  } else if (args.length !== 2 || args[0] !== "--out") {
    console.error(
      "Usage: bun run rag:eval:mixed:until-complete --out <unique-output-prefix>",
    );
    process.exitCode = 2;
  } else {
    try {
      await runMixedTutorUntilComplete(args[1]);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}

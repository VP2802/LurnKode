import { expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = fileURLToPath(new URL("..", import.meta.url));
const scriptPath = join(appDir, "scripts/evaluateMixedTutorUntilComplete.ts");

async function runWrapper(completeAfter: number) {
  const tempDir = await mkdtemp(join(tmpdir(), "lurnkode-mixed-eval-"));
  const binDir = join(tempDir, "bin");
  const statePath = join(tempDir, "calls.json");
  const outPrefix = join(tempDir, "evaluation");
  const fakeBunPath = join(binDir, "bun");

  await mkdir(binDir, { recursive: true });
  await writeFile(
    fakeBunPath,
    `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const statePath = process.env.EVAL_TEST_STATE;
const calls = fs.existsSync(statePath)
  ? JSON.parse(fs.readFileSync(statePath, "utf8"))
  : [];
calls.push(args);
fs.writeFileSync(statePath, JSON.stringify(calls));
const outPrefix = args[args.indexOf("--out") + 1];
const complete = calls.length >= Number(process.env.EVAL_TEST_COMPLETE_AFTER);
fs.writeFileSync(outPrefix + ".traces.json", JSON.stringify({}));
fs.writeFileSync(outPrefix + ".report.json", JSON.stringify({
  calibrationResults: { complete },
  testResults: { complete },
}));
process.exitCode = complete ? 0 : 1;
`,
    { mode: 0o755 },
  );
  await chmod(fakeBunPath, 0o755);

  const child = Bun.spawn(
    [process.execPath, scriptPath, "--out", outPrefix],
    {
      cwd: appDir,
      env: {
        PATH: `${binDir}:${process.env.PATH ?? ""}`,
        EVAL_TEST_STATE: statePath,
        EVAL_TEST_COMPLETE_AFTER: String(completeAfter),
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  const exitCode = await child.exited;
  const calls = await Bun.file(statePath).exists()
    ? JSON.parse(await readFile(statePath, "utf8"))
    : [];

  return {
    tempDir,
    outPrefix,
    exitCode,
    stdout,
    stderr,
    calls: calls as string[][],
  };
}

test("mixed evaluation resumes the latest trace until both splits complete", async () => {
  const result = await runWrapper(2);
  try {
    expect(result.exitCode).toBe(0);
    expect(result.calls).toHaveLength(2);
    expect(result.calls[0]).toContain("rag:eval");
    const resumeIndex = result.calls[1].indexOf("--resume");
    expect(result.calls[1][resumeIndex + 1]).toBe(
      `${result.outPrefix}.traces.json`,
    );
    expect(result.calls[1]).toContain(`${result.outPrefix}-resume-1`);
  } finally {
    await rm(result.tempDir, { recursive: true });
  }
});

test("mixed evaluation stops after five resumes and keeps the latest trace", async () => {
  const result = await runWrapper(Number.MAX_SAFE_INTEGER);
  try {
    expect(result.exitCode).toBe(1);
    expect(result.calls).toHaveLength(6);
    expect(result.stderr).toContain("Maximum resume attempts reached");
    expect(result.stderr).toContain(
      `${result.outPrefix}-resume-5.traces.json`,
    );
  } finally {
    await rm(result.tempDir, { recursive: true });
  }
});

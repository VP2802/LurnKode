import { expect, test } from "bun:test";
import { parseStandaloneOptions } from "../src/cli/options.ts";

test("CLI validates input before startup/provider work", () => {
  for (const args of [
    ["--serve", "--port", "0"],
    ["--serve", "--port", "2.5"],
    ["--question", "  "],
    ["--question", "x".repeat(4001)],
    ["--eval", "--question", "hi"],
    ["--check", "--thresholds", "0.5,"],
    ["--check", "--reviews", "missing.json"],
    ["--question", "hi", "--collection-id", "invalid"],
  ])
    expect(() => parseStandaloneOptions(args)).toThrow();
  expect(parseStandaloneOptions(["--serve", "--port", "8005"])).toMatchObject({
    mode: "serve",
    port: 8005,
  });
  expect(parseStandaloneOptions(["--question", "  Explain  "])).toMatchObject({
    mode: "ask",
    question: "Explain",
  });
  expect(
    parseStandaloneOptions([
      "--replay",
      "trace.json",
      "--reviews",
      "review.json",
    ]),
  ).toMatchObject({ mode: "replay" });
});

test("resume is an explicit live-evaluation option", () => {
  expect(
    parseStandaloneOptions(["--eval", "--resume", "previous.traces.json"])
      .resumePath,
  ).toBe("previous.traces.json");
  expect(() =>
    parseStandaloneOptions(["--check", "--resume", "previous.traces.json"]),
  ).toThrow();
});

test("CLI rejects incompatible resume before cold indexing or provider setup", async () => {
  const { mkdtemp, writeFile, rm, access } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "rag-resume-cli-"));
  try {
    const trace = join(dir, "old.traces.json");
    const dataDir = join(dir, "cold-data");
    await writeFile(trace, JSON.stringify({ config: { pipeline: "wrong" } }));
    const child = Bun.spawnSync(
      [
        process.execPath,
        "scripts/standalone.ts",
        "--eval",
        "--resume",
        trace,
        "--data-dir",
        dataDir,
        "--out",
        join(dir, "result"),
      ],
      {
        cwd: new URL("..", import.meta.url).pathname,
        env: { ...process.env, GEMINI_API_KEY: "" },
      },
    );
    expect(child.exitCode).not.toBe(0);
    expect(child.stderr.toString()).toContain("Resume requires");
    await expect(access(dataDir)).rejects.toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

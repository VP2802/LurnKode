import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { frameStdin } from "../../src/sandbox/docker";
import { buildSafeSubprocessEnv, runInSubprocess } from "../../src/sandbox/subprocess";

const BASE_OPTS = {
  image: "m6-sandbox-python:local",
  mode: "py" as const,
  timeLimitMs: 1000,
  memoryMb: 128,
  cpus: 1,
  pids: 64,
  tmpfsMb: 32,
  maxStdoutBytes: 64 * 1024,
  maxStderrBytes: 1024,
};

describe("hardened subprocess sandbox (Render Free mode)", () => {
  test("executes valid Python code with stdin and captures stdout", async () => {
    const code = Buffer.from("s = input().strip()\nprint(s[::-1])\n");
    const res = await runInSubprocess({
      ...BASE_OPTS,
      stdin: frameStdin(code, "lurnkode\n"),
    });
    expect(res.timedOut).toBe(false);
    expect(res.exitCode).toBe(0);
    expect(res.stdout.toString("utf8").trim()).toBe("edoknrul");
  });

  test("enforces hard timeout on infinite loop and cleans up temp directory", async () => {
    const beforeDirs = new Set(readdirSync(tmpdir()).filter((d) => d.startsWith("judge-")));
    const code = Buffer.from("while True:\n    pass\n");
    const res = await runInSubprocess({
      ...BASE_OPTS,
      timeLimitMs: 300,
      stdin: frameStdin(code, ""),
    });
    expect(res.timedOut).toBe(true);
    const afterDirs = readdirSync(tmpdir()).filter((d) => d.startsWith("judge-"));
    const leaked = afterDirs.filter((d) => !beforeDirs.has(d));
    expect(leaked).toEqual([]);
  });

  test("isolates environment variables so server secrets are never exposed to learner code", async () => {
    process.env.M6_TEST_SECRET_DB_URL = "postgres://secret:password@prod/db";
    process.env.M6_TEST_GEMINI_KEY = "AIzaSy-secret-key-test";
    try {
      const safeEnv = buildSafeSubprocessEnv("/tmp/judge-test");
      expect(safeEnv.M6_TEST_SECRET_DB_URL).toBeUndefined();
      expect(safeEnv.M6_TEST_GEMINI_KEY).toBeUndefined();

      const code = Buffer.from("import os, json\nprint(json.dumps(dict(os.environ)))\n");
      const res = await runInSubprocess({
        ...BASE_OPTS,
        stdin: frameStdin(code, ""),
      });
      expect(res.exitCode).toBe(0);
      const output = res.stdout.toString("utf8");
      expect(output).not.toContain("M6_TEST_SECRET_DB_URL");
      expect(output).not.toContain("M6_TEST_GEMINI_KEY");
      expect(output).not.toContain("AIzaSy-secret-key-test");
    } finally {
      delete process.env.M6_TEST_SECRET_DB_URL;
      delete process.env.M6_TEST_GEMINI_KEY;
    }
  });

  test("serializes concurrent executions (concurrency = 1) to prevent OOM", async () => {
    const code = Buffer.from(
      "import time\ns = time.time()\ntime.sleep(0.15)\ne = time.time()\nprint(f'{s:.4f},{e:.4f}')\n",
    );
    const results = await Promise.all([
      runInSubprocess({ ...BASE_OPTS, timeLimitMs: 2000, stdin: frameStdin(code, "") }),
      runInSubprocess({ ...BASE_OPTS, timeLimitMs: 2000, stdin: frameStdin(code, "") }),
      runInSubprocess({ ...BASE_OPTS, timeLimitMs: 2000, stdin: frameStdin(code, "") }),
    ]);

    const intervals = results.map((r) => {
      expect(r.exitCode).toBe(0);
      const [s = 0, e = 0] = r.stdout.toString("utf8").trim().split(",").map(Number);
      expect(Number.isFinite(s)).toBe(true);
      expect(Number.isFinite(e)).toBe(true);
      return { s, e };
    });

    // Sort by start time and verify intervals never overlap (strictly serialized execution)
    intervals.sort((a, b) => a.s - b.s);
    for (let i = 1; i < intervals.length; i++) {
      const curr = intervals[i]!;
      const prev = intervals[i - 1]!;
      expect(curr.s).toBeGreaterThanOrEqual(prev.e - 0.02);
    }
  });
});

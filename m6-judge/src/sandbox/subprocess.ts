import { spawn } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SandboxRunOptions, SandboxRunResult } from "./docker";

const EXIT_COMPILE_ERROR = 90;

/** Strict serial mutex: guarantees at most 1 compile/run subprocess executes at any time (OOM protection). */
let lockTail: Promise<void> = Promise.resolve();

export async function withExecutionLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = lockTail;
  let release!: () => void;
  lockTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

/** Unpacks "<payloadLen>\n<payload><programStdin>" produced by frameStdin(). */
export function unframeStdin(framed: Buffer): { payload: Buffer; programStdin: Buffer } {
  const nl = framed.indexOf(0x0a);
  if (nl === -1) return { payload: framed, programStdin: Buffer.alloc(0) };
  const len = Number(framed.subarray(0, nl).toString("utf8"));
  if (!Number.isInteger(len) || len < 0) return { payload: framed, programStdin: Buffer.alloc(0) };
  const start = nl + 1;
  return {
    payload: framed.subarray(start, start + len),
    programStdin: framed.subarray(start + len),
  };
}

/** Minimal sanitized environment — never inherits server secrets (DATABASE_URL, REDIS_URL, API keys, etc.). */
export function buildSafeSubprocessEnv(workDir: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    LANG: "C.UTF-8",
    LC_ALL: "C.UTF-8",
    HOME: workDir,
    TMPDIR: workDir,
  };
  if (process.platform === "win32" && process.env.SystemRoot) {
    env.SystemRoot = process.env.SystemRoot;
  }
  return env;
}

function getTimeoutMultiplier(): number {
  const raw = Number(process.env.M6_TIMEOUT_MULTIPLIER ?? 1);
  return Number.isFinite(raw) && raw >= 1 && raw <= 5 ? raw : 1;
}

function killProcessGroup(pid: number | undefined) {
  if (!pid) return;
  try {
    if (process.platform !== "win32") {
      // Negative PID kills the entire detached process group (prevents orphan child processes).
      process.kill(-pid, "SIGKILL");
      return;
    }
  } catch {
    // Fall back to direct PID kill below.
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Process already exited.
  }
}

interface SpawnSpec {
  cmd: string;
  args: string[];
  cwd: string;
  stdin: Buffer;
  timeoutMs: number;
  memoryMb: number;
  pids: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
}

function runCommandCapped(spec: SpawnSpec): Promise<SandboxRunResult> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const isLinux = process.platform === "linux";

    let spawnCmd = spec.cmd;
    let spawnArgs = spec.args;

    if (isLinux) {
      // Use prlimit (util-linux, syscall prlimit64) instead of dash's ulimit because Debian /bin/sh (dash)
      // does not support `ulimit -u` (RLIMIT_NPROC), which would allow fork bombs to escape.
      const isCompiler = spec.cmd === cppCompiler();
      const memBytes = Math.max(64, spec.memoryMb) * 1024 * 1024;
      const maxProcs = Math.max(16, spec.pids);
      const maxFileBytes = isCompiler ? 32 * 1024 * 1024 : 5 * 1024 * 1024;
      spawnCmd = "prlimit";
      spawnArgs = [
        ...(isCompiler ? [] : [`--as=${memBytes}`, `--nproc=${maxProcs}`]),
        `--fsize=${maxFileBytes}`,
        "--",
        spec.cmd,
        ...spec.args,
      ];
    }

    const child = spawn(spawnCmd, spawnArgs, {
      cwd: spec.cwd,
      env: buildSafeSubprocessEnv(spec.cwd),
      detached: process.platform !== "win32",
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let stdoutExceeded = false;
    let timedOut = false;
    let settled = false;

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessGroup(child.pid);
    }, spec.timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      if (stdoutExceeded) return;
      stdoutBytes += chunk.length;
      if (stdoutBytes > spec.maxStdoutBytes) {
        stdoutExceeded = true;
        const keep = chunk.length - (stdoutBytes - spec.maxStdoutBytes);
        if (keep > 0) stdoutChunks.push(chunk.subarray(0, keep));
        killProcessGroup(child.pid);
      } else {
        stdoutChunks.push(chunk);
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (stderrBytes >= spec.maxStderrBytes) return;
      const remain = spec.maxStderrBytes - stderrBytes;
      stderrChunks.push(chunk.length > remain ? chunk.subarray(0, remain) : chunk);
      stderrBytes += Math.min(chunk.length, remain);
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const exitCode = code !== null ? code : signal === "SIGKILL" ? 137 : 1;
      resolve({
        exitCode,
        timedOut,
        stdout: Buffer.concat(stdoutChunks),
        stdoutExceeded,
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        durationMs: Date.now() - started,
      });
    });

    child.stdin.on("error", () => {
      // Ignore EPIPE when child exits early without consuming stdin.
    });
    if (spec.stdin.length > 0) child.stdin.write(spec.stdin);
    child.stdin.end();
  });
}

function pythonBinary(): string {
  if (process.env.M6_PYTHON_BIN?.trim()) return process.env.M6_PYTHON_BIN.trim();
  return process.platform === "win32" ? "python" : "python3";
}

function cppCompiler(): string {
  return process.env.M6_CPP_BIN?.trim() || "g++";
}

/**
 * Hardened subprocess runner for PaaS environments without a Docker socket (e.g., Render Free Tier).
 * Enforces concurrency=1, minimal sanitized env, isolated temp dir cleanup, OS ulimits, and process-group kill.
 */
export async function runInSubprocess(o: SandboxRunOptions): Promise<SandboxRunResult> {
  return withExecutionLock(async () => {
    const workDir = await mkdtemp(join(tmpdir(), "judge-"));
    try {
      const { payload, programStdin } = unframeStdin(o.stdin);
      const multiplier = getTimeoutMultiplier();

      if (o.mode === "py") {
        const scriptPath = join(workDir, "solution.py");
        await writeFile(scriptPath, payload);
        return await runCommandCapped({
          cmd: pythonBinary(),
          args: ["-I", "-B", scriptPath],
          cwd: workDir,
          stdin: programStdin,
          timeoutMs: Math.round(o.timeLimitMs * multiplier),
          memoryMb: o.memoryMb,
          pids: Math.min(o.pids, 32),
          maxStdoutBytes: o.maxStdoutBytes,
          maxStderrBytes: o.maxStderrBytes,
        });
      }

      if (o.mode === "cpp-compile") {
        const srcPath = join(workDir, "solution.cpp");
        const outPath = join(workDir, process.platform === "win32" ? "solution.exe" : "solution.out");
        await writeFile(srcPath, payload);
        const compileTimeout = Number(
          process.env.M6_COMPILE_TIMEOUT_MS ?? Math.max(o.timeLimitMs, 15_000),
        );
        const res = await runCommandCapped({
          cmd: cppCompiler(),
          args: ["-O2", "-std=c++20", srcPath, "-o", outPath],
          cwd: workDir,
          stdin: Buffer.alloc(0),
          timeoutMs: compileTimeout,
          memoryMb: Math.max(o.memoryMb, 512),
          pids: Math.max(o.pids, 128),
          maxStdoutBytes: o.maxStdoutBytes,
          maxStderrBytes: Math.max(o.maxStderrBytes, 4096),
        });
        if (res.timedOut) return res;
        if (res.exitCode !== 0) {
          return { ...res, exitCode: EXIT_COMPILE_ERROR };
        }
        const binary = await readFile(outPath);
        return { ...res, stdout: binary };
      }

      // bin-run
      const binPath = join(workDir, process.platform === "win32" ? "solution.exe" : "solution.out");
      await writeFile(binPath, payload);
      if (process.platform !== "win32") await chmod(binPath, 0o700);
      return await runCommandCapped({
        cmd: binPath,
        args: [],
        cwd: workDir,
        stdin: programStdin,
        timeoutMs: Math.round(o.timeLimitMs * multiplier),
        memoryMb: o.memoryMb,
        pids: o.pids,
        maxStdoutBytes: o.maxStdoutBytes,
        maxStderrBytes: o.maxStderrBytes,
      });
    } finally {
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  });
}

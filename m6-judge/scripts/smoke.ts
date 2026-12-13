/**
 * Smoke test CLI for M6 Judge API (`bun run smoke`).
 *
 * Env:
 *   JUDGE_API_URL   (default: http://localhost:4000)
 *   JUDGE_API_TOKEN (default: dev-m3-token)
 *   OPS_API_TOKEN   (default: dev-ops-token)
 */

const JUDGE_API_URL = (process.env.JUDGE_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const JUDGE_API_TOKEN = process.env.JUDGE_API_TOKEN ?? "dev-m3-token";
const OPS_API_TOKEN = process.env.OPS_API_TOKEN ?? "dev-ops-token";

interface SmokeCase {
  name: string;
  language: "python" | "cpp";
  sourceCode: string;
  expectedVerdict: "AC" | "WA" | "CE";
}

const CASES: SmokeCase[] = [
  {
    name: "Python AC (sum two numbers)",
    language: "python",
    sourceCode: "a, b = map(int, input().split())\nprint(a + b)\n",
    expectedVerdict: "AC",
  },
  {
    name: "Python WA (wrong output)",
    language: "python",
    sourceCode: "print(999)\n",
    expectedVerdict: "WA",
  },
  {
    name: "C++ CE (syntax error)",
    language: "cpp",
    sourceCode: "#include <iostream>\nint main() { std::cout << missing_var }\n",
    expectedVerdict: "CE",
  },
];

async function pollSubmission(id: string, timeoutMs = 20_000): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${JUDGE_API_URL}/internal/v1/judge-submissions/${id}`, {
      headers: { authorization: `Bearer ${JUDGE_API_TOKEN}` },
    });
    if (!res.ok) throw new Error(`GET status failed: HTTP ${res.status}`);
    const body = (await res.json()) as Record<string, unknown>;
    if (body.status === "completed" || body.status === "failed") return body;
    await Bun.sleep(250);
  }
  throw new Error(`Timed out waiting for submission ${id}`);
}

async function main() {
  console.log(`[smoke] Target: ${JUDGE_API_URL}`);

  const health = await fetch(`${JUDGE_API_URL}/health`);
  if (!health.ok) throw new Error(`/health failed: HTTP ${health.status}`);
  console.log(`[smoke] PASS /health (${health.status})`);

  const ready = await fetch(`${JUDGE_API_URL}/ready`);
  if (!ready.ok) throw new Error(`/ready failed: HTTP ${ready.status}`);
  console.log(`[smoke] PASS /ready (${ready.status})`);

  for (const c of CASES) {
    const clientSubmissionId = crypto.randomUUID();
    const res = await fetch(`${JUDGE_API_URL}/internal/v1/judge-submissions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${JUDGE_API_TOKEN}`,
        "idempotency-key": `smoke-${clientSubmissionId}`,
        "x-trace-id": `smoke-${clientSubmissionId.slice(0, 12)}`,
      },
      body: JSON.stringify({
        contractVersion: "1.0",
        clientSubmissionId,
        attemptId: crypto.randomUUID(),
        assessmentItemId: crypto.randomUUID(),
        revision: 1,
        language: c.language,
        sourceCode: c.sourceCode,
        judgePackage: {
          packageId: "smoke-sum-v1",
          version: 1,
          comparisonMode: "trim_trailing_whitespace",
          testCases: [
            { testCaseId: "tc-1", stdin: "2 3\n", expectedOutput: "5\n", visibility: "public" },
            { testCaseId: "tc-2", stdin: "10 25\n", expectedOutput: "35\n", visibility: "hidden" },
          ],
        },
        requestedRuntimeLimits: { cpuCores: 1, memoryLimitMb: 128, timeLimitMs: 3000 },
      }),
    });
    if (res.status !== 202) {
      throw new Error(`${c.name}: expected 202, got ${res.status} (${await res.text()})`);
    }
    const { judgeSubmissionId } = (await res.json()) as { judgeSubmissionId: string };
    const final = await pollSubmission(judgeSubmissionId);
    if (final.verdict !== c.expectedVerdict) {
      throw new Error(`${c.name}: expected verdict=${c.expectedVerdict}, got ${JSON.stringify(final)}`);
    }
    const evRes = await fetch(`${JUDGE_API_URL}/internal/v1/judge-submissions/${judgeSubmissionId}/events`, {
      headers: { authorization: `Bearer ${OPS_API_TOKEN}` },
    });
    if (!evRes.ok) throw new Error(`${c.name}: GET /events failed with ${evRes.status}`);
    console.log(`[smoke] PASS ${c.name} -> verdict=${final.verdict} (id=${judgeSubmissionId})`);
  }

  const opsRes = await fetch(`${JUDGE_API_URL}/internal/v1/ops/summary`, {
    headers: { authorization: `Bearer ${OPS_API_TOKEN}` },
  });
  if (!opsRes.ok) throw new Error(`GET /ops/summary failed: HTTP ${opsRes.status}`);
  console.log(`[smoke] PASS /internal/v1/ops/summary ->`, await opsRes.json());
}

main().catch((err) => {
  console.error(`[smoke] FAIL:`, err instanceof Error ? err.message : err);
  process.exit(1);
});

import { Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { createApp } from "./api/app";
import { env, parseServiceTokens } from "./config";
import { connectDb } from "./db/client";
import { createStore } from "./db/store";
import { dispatchCallbacks, dispatchEnqueue, reconcile } from "./dispatcher/dispatch";
import { executeSubmission } from "./judge/execute";
import { QUEUE_NAME, QUEUE_PREFIX } from "./queue";
import { processJob } from "./worker/process";

/**
 * Combined Render Free Tier entrypoint (M6_COMBINED_MODE=true):
 * Runs Judge API + Outbox Dispatcher + BullMQ Worker asynchronously inside a single Web Service
 * with DB pool capped at 5, Redis key prefix + retention limits, concurrency=1 for subprocess safety,
 * and graceful SIGTERM shutdown.
 */
const tokens = parseServiceTokens(process.env.SERVICE_TOKENS);
if (tokens.length === 0) throw new Error("SERVICE_TOKENS must be configured");

const sql = await connectDb(Number(process.env.DB_POOL_MAX ?? 5));
const store = createStore(sql);

const redisOpts = { maxRetriesPerRequest: null, enableReadyCheck: false };
const queueRedis = new IORedis(env.redisUrl(), redisOpts);
const workerRedis = new IORedis(env.redisUrl(), redisOpts);

const queue = new Queue(QUEUE_NAME, {
  connection: queueRedis,
  prefix: QUEUE_PREFIX,
  defaultJobOptions: {
    removeOnComplete: { age: 3600, count: 100 },
    removeOnFail: { age: 86400, count: 100 },
  },
});

const isSubprocess = process.env.M6_SANDBOX_MODE === "subprocess";
const concurrency = isSubprocess ? 1 : Number(process.env.WORKER_CONCURRENCY ?? 1);
const lockDuration = Number(
  process.env.M6_WORKER_LOCK_DURATION_MS ?? (isSubprocess || process.env.M6_COMBINED_MODE === "true" ? 180_000 : 60_000),
);

const worker = new Worker(
  QUEUE_NAME,
  (job) => processJob({ store, execute: executeSubmission }, job as never),
  {
    connection: workerRedis,
    prefix: QUEUE_PREFIX,
    concurrency,
    lockDuration,
    stalledInterval: 60_000,
  },
);

worker.on("stalled", (jobId) =>
  console.warn(JSON.stringify({ level: "warn", msg: "job stalled", jobId })),
);
worker.on("failed", (job, err) =>
  console.warn(JSON.stringify({ level: "warn", msg: "job attempt failed", jobId: job?.id, err: err.message })),
);
worker.on("error", (err) =>
  console.error(JSON.stringify({ level: "error", msg: "worker error", err: err.message })),
);

const app = createApp({
  store,
  tokens,
  rateLimitPerMin: Number(process.env.RATE_LIMIT_PER_MIN ?? 600),
});
const port = env.port(4000);
app.listen({ port, hostname: "0.0.0.0", maxRequestBodySize: 4 * 1024 * 1024 });
console.log(
  JSON.stringify({
    level: "info",
    msg: "m6-judge combined service started",
    port,
    sandboxMode: process.env.M6_SANDBOX_MODE ?? "docker",
    concurrency,
    redisPrefix: QUEUE_PREFIX,
  }),
);

let stopping = false;
let lastReconcile = 0;

async function runDispatcherTick() {
  if (stopping) return;
  try {
    await dispatchEnqueue({ store, queue });
    await dispatchCallbacks({
      store,
      callbackUrl: env.callbackUrl(),
      callbackToken: env.callbackToken(),
      fetch,
    });
    if (Date.now() - lastReconcile > 30_000) {
      lastReconcile = Date.now();
      const n = await reconcile(store);
      if (n > 0) console.log(JSON.stringify({ level: "warn", msg: "reconciled stuck submissions", count: n }));
    }
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "dispatcher tick failed", err: (e as Error).message }));
  } finally {
    if (!stopping) {
      setTimeout(() => {
        void runDispatcherTick();
      }, 500);
    }
  }
}

setTimeout(() => {
  void runDispatcherTick();
}, 250);

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  console.log(JSON.stringify({ level: "info", msg: "graceful shutdown started", signal }));
  try {
    await app.stop();
  } catch {}
  try {
    await worker.close();
  } catch {}
  try {
    await queue.close();
  } catch {}
  queueRedis.disconnect();
  workerRedis.disconnect();
  try {
    await sql.end({ timeout: 5 });
  } catch {}
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

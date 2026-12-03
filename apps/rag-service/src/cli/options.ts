import { parseArgs } from "node:util";
import { validateExternalId, validateText } from "../services/validation.ts";
import { MAX_QUESTION_CHARACTERS } from "../services/retrievalService.ts";
import { DEFAULT_THRESHOLDS } from "../evaluation/config.ts";

export interface CliOptions {
  mode: "check" | "serve" | "ask" | "evaluate" | "replay" | "help";
  corpusPath?: string;
  datasetPath?: string;
  dataDir?: string;
  out?: string;
  question?: string;
  collectionId?: string;
  conversationId?: string;
  replayPath?: string;
  resumePath?: string;
  reviewsPath?: string;
  thresholds: number[];
  port: number;
}
export function parseStandaloneOptions(args: string[]): CliOptions {
  const { values } = parseArgs({
    args,
    strict: true,
    options: {
      help: { type: "boolean" },
      check: { type: "boolean" },
      serve: { type: "boolean" },
      eval: { type: "boolean" },
      live: { type: "boolean" },
      question: { type: "string" },
      replay: { type: "string" },
      resume: { type: "string" },
      reviews: { type: "string" },
      corpus: { type: "string" },
      dataset: { type: "string" },
      "data-dir": { type: "string" },
      out: { type: "string" },
      "collection-id": { type: "string" },
      "conversation-id": { type: "string" },
      port: { type: "string" },
      thresholds: { type: "string" },
    },
  });
  const common = {
    corpusPath: values.corpus,
    datasetPath: values.dataset,
    dataDir: values["data-dir"],
    out: values.out,
    port: 8004,
    thresholds: DEFAULT_THRESHOLDS,
  };
  if (values.help) return { ...common, mode: "help" };
  const modes = [
    values.check && "check",
    values.serve && "serve",
    (values.eval || values.live) && "evaluate",
    values.question !== undefined && "ask",
    values.replay !== undefined && "replay",
  ].filter(Boolean);
  if (modes.length !== 1)
    throw new Error(
      'Choose --check, --serve, --eval, --question "...", or --replay <trace.json>',
    );
  const mode = modes[0] as CliOptions["mode"];
  if (values.resume !== undefined && mode !== "evaluate")
    throw new Error("--resume requires --eval");
  if (values.port !== undefined && mode !== "serve")
    throw new Error("--port is only valid with --serve");
  const port = Number(values.port ?? 8004);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid --port");
  if (values.reviews && mode !== "replay")
    throw new Error("--reviews requires --replay");
  if (values["conversation-id"] && mode !== "ask")
    throw new Error("--conversation-id requires --question");
  const question =
    values.question === undefined
      ? undefined
      : validateText(values.question, "question").trim();
  if (question && question.length > MAX_QUESTION_CHARACTERS)
    throw new Error("Question exceeds character limit");
  const thresholds = values.thresholds
    ? values.thresholds.split(",").map((part) => {
        if (!part.trim()) throw new Error("Empty threshold");
        const n = Number(part);
        if (!Number.isFinite(n) || n < -1 || n > 1)
          throw new Error("Thresholds must be in [-1,1]");
        return n;
      })
    : DEFAULT_THRESHOLDS;
  return {
    ...common,
    mode,
    port,
    question,
    thresholds: [...new Set(thresholds)],
    replayPath: values.replay,
    resumePath: values.resume,
    reviewsPath: values.reviews,
    collectionId: values["collection-id"]
      ? validateExternalId(values["collection-id"])
      : undefined,
    conversationId: values["conversation-id"]
      ? validateExternalId(values["conversation-id"])
      : undefined,
  };
}

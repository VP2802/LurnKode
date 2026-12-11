export const HELP = `Standalone RAG (no M1/M2/database server)
  bun start                                      Start local API
  bun run rag:check                              Check corpus/dataset, no API calls
  bun run rag:ask --question "..."                Ask and save a conversation
  bun run rag:eval --out evaluation-results/run   Evaluate and save detailed results
  bun run eval --replay <trace.json>              Rescore without model calls
Options: --corpus <file> --dataset <file> --data-dir <dir> --collection-id <uuid>
         --conversation-id <uuid> --reviews <file> --thresholds 0.45,0.55 --out <prefix>
         --resume <trace.json> (with --eval, reuse successful cases from the same configuration)`;

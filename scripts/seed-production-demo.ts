/**
 * Idempotent production-scale demo seeder for LurnKode LMS (M1, M2, M3, M4).
 * Safe to run multiple times without creating duplicate rows or FK errors.
 *
 * Usage:
 *   bun run scripts/seed-production-demo.ts
 */
import { SQL } from "bun";

const DB_URL =
  process.env.DATABASE_URL ||
  "postgresql://lurnkode_user:lurnkode_password@localhost:5432/lurnkode_db";
const API_URL = process.env.API_URL || "http://localhost:8000";
const RAG_URL = process.env.RAG_URL || "http://localhost:4004";
const INTERNAL_KEY =
  process.env.INTERNAL_SERVICE_KEY || "lurnkode_internal_secret_key_m4";

const COURSE_A_ID = "10000000-0000-4000-8000-000000000001"; // Algorithms & Data Structures Mastery
const COURSE_B_ID = "10000000-0000-4000-8000-000000000002"; // Database Internals & PostgreSQL
const COURSE_C_ID = "10000000-0000-4000-8000-000000000003"; // Systems Programming in C++20

const makeUuid = (prefix: string, idx: number) =>
  `${prefix}-0000-4000-8000-${String(idx).padStart(12, "0")}`;

async function main() {
  const sql = new SQL(DB_URL);

  try {
    console.log("🌱 Starting idempotent production-scale seed...");

    const adminHash = await Bun.password.hash("AdminPass123!A", { algorithm: "argon2id" });
    const instHash = await Bun.password.hash("InstructorPass123!A", { algorithm: "argon2id" });
    const learnerHash = await Bun.password.hash("LearnerPass123!A", { algorithm: "argon2id" });

    // -------------------------------------------------------------------------
    // 1. USERS (2 Admins, 3 Instructors, 16 Learners)
    // -------------------------------------------------------------------------
    const upsertUser = async (
      email: string,
      fullName: string,
      role: "Admin" | "Instructor" | "Learner",
      passwordHash: string,
      preserveExistingPassword = false,
    ): Promise<string> => {
      const rows = preserveExistingPassword
        ? await sql`
            INSERT INTO users (email, password_hash, full_name, role, status)
            VALUES (${email}, ${passwordHash}, ${fullName}, ${role}, 'active')
            ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, status = 'active'
            RETURNING id
          `
        : await sql`
            INSERT INTO users (email, password_hash, full_name, role, status)
            VALUES (${email}, ${passwordHash}, ${fullName}, ${role}, 'active')
            ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash, status = 'active'
            RETURNING id
          `;
      const id = rows[0].id as string;
      if (role === "Instructor") {
        await sql`INSERT INTO instructors (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`;
      } else if (role === "Learner") {
        await sql`INSERT INTO learners (id) VALUES (${id}) ON CONFLICT (id) DO NOTHING`;
      }
      return id;
    };

    const admin1Id = await upsertUser("admin@local.test", "Platform Admin One", "Admin", adminHash, true);
    const admin2Id = await upsertUser("admin2@lurnkode.test", "Platform Admin Two", "Admin", adminHash);

    const inst1Id = await upsertUser("e2e-instructor1@lurnkode.test", "Dr. Alan Turing", "Instructor", instHash, true);
    const inst2Id = await upsertUser("e2e-instructor2@lurnkode.test", "Prof. Grace Hopper", "Instructor", instHash, true);
    const inst3Id = await upsertUser("instructor3@lurnkode.test", "Dr. Linus Torvalds", "Instructor", instHash);
    const instructorIds = [inst1Id, inst2Id, inst3Id];

    const learnerIds: string[] = [];
    learnerIds.push(
      await upsertUser("e2e-learner@lurnkode.test", "E2E Demo Learner", "Learner", learnerHash, true),
    );
    for (let i = 1; i <= 15; i++) {
      const pad = String(i).padStart(2, "0");
      const lid = await upsertUser(
        `learner${pad}@lurnkode.test`,
        `Demo Learner ${pad}`,
        "Learner",
        learnerHash,
      );
      learnerIds.push(lid);
    }
    console.log(`✅ Users seeded: 2 Admins, 3 Instructors, ${learnerIds.length} Learners`);

    // -------------------------------------------------------------------------
    // 2. CATEGORIES (7 total: 6 assigned to courses, 1 empty for delete test)
    // -------------------------------------------------------------------------
    const categoryNames = [
      "Algorithms & DSA",
      "Systems & C++",
      "Python & AI",
      "Web Engineering",
      "Databases",
      "Cloud & DevOps",
      "Legacy Archive", // intentionally kept empty
    ];
    const catMap = new Map<string, string>();
    for (const name of categoryNames) {
      const rows = await sql`
        INSERT INTO categories (name)
        VALUES (${name})
        ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `;
      catMap.set(name, rows[0].id as string);
    }
    console.log(`✅ Categories seeded: ${catMap.size} (including 1 empty: Legacy Archive)`);

    // -------------------------------------------------------------------------
    // 3. COURSES (18 courses: 14 published, 4 draft/unpublished -> 3+ pages)
    // -------------------------------------------------------------------------
    const courseSpecs: Array<{
      id: string;
      instructorId: string;
      category: string;
      title: string;
      description: string;
      prerequisites?: string | null;
      status: "published" | "draft";
    }> = [
      {
        id: COURSE_A_ID,
        instructorId: inst1Id,
        category: "Algorithms & DSA",
        title: "Algorithms & Data Structures Mastery",
        description:
          "Master Binary Search, Dynamic Programming, Trees, and Graph Traversal (BFS/DFS) with rigorous Big-O analysis and coding labs.",
        status: "published",
      },
      {
        id: COURSE_B_ID,
        instructorId: inst2Id,
        category: "Databases",
        title: "Database Internals & PostgreSQL",
        description:
          "Deep dive into B-Tree storage engines, MVCC concurrency control, Write-Ahead Logging (WAL), and query planner optimization.",
        status: "published",
      },
      {
        id: COURSE_C_ID,
        instructorId: inst3Id,
        category: "Systems & C++",
        title: "Systems Programming in C++20",
        description:
          "Build high-performance software with RAII, smart pointers, lock-free concurrency, and modern C++20 templates.",
        prerequisites: "Algorithms & Data Structures Mastery",
        status: "published",
      },
      {
        id: makeUuid("10000000", 4),
        instructorId: inst1Id,
        category: "Python & AI",
        title: "Applied Python for Machine Learning",
        description: "NumPy vectorization, feature engineering, evaluation metrics, and clean ML pipelines in Python 3.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 5),
        instructorId: inst2Id,
        category: "Web Engineering",
        title: "Full-Stack TypeScript with Next.js & Bun",
        description: "Production REST APIs, JWT authentication, React Server Components, and automated Playwright E2E testing.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 6),
        instructorId: inst3Id,
        category: "Cloud & DevOps",
        title: "Docker Containers & CI/CD Pipelines",
        description: "Multi-stage Docker builds, Linux cgroups/ulimits, GitHub Actions, and zero-downtime cloud deployments.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 7),
        instructorId: inst1Id,
        category: "Algorithms & DSA",
        title: "Competitive Programming: Graph Theory",
        description: "Shortest paths (Dijkstra, Bellman-Ford), Minimum Spanning Trees, and Strongly Connected Components.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 8),
        instructorId: inst2Id,
        category: "Databases",
        title: "SQL Query Tuning & Indexing Lab",
        description: "Analyze EXPLAIN ANALYZE plans, composite indexes, partial indexes, and partitioning strategies.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 9),
        instructorId: inst3Id,
        category: "Systems & C++",
        title: "Operating Systems & Process Isolation",
        description: "Virtual memory, Linux namespaces, signals, process groups, and sandboxed code execution.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 10),
        instructorId: inst1Id,
        category: "Python & AI",
        title: "Retrieval-Augmented Generation (RAG) Systems",
        description: "Document chunking, pgvector similarity search, grounded citations, and prompt-injection defense.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 11),
        instructorId: inst2Id,
        category: "Web Engineering",
        title: "API Security & OWASP Defense",
        description: "Preventing IDOR, XSS, CSRF, SQL injection, and broken session management in modern web apps.",
        status: "published",
      },
      {
        id: makeUuid("10000000", 12),
        instructorId: inst3Id,
        category: "Cloud & DevOps",
        title: "Distributed Queues with Redis & BullMQ",
        description: "Idempotent job processing, transactional outbox patterns, retries, and exponential backoff.",
        prerequisites: "Database Internals & PostgreSQL",
        status: "published",
      },
      {
        id: makeUuid("10000000", 13),
        instructorId: inst1Id,
        category: "Algorithms & DSA",
        title: "Dynamic Programming Patterns",
        description: "Knapsack, LIS, interval DP, bitmask DP, and state space compression techniques.",
        prerequisites: "Algorithms & Data Structures Mastery",
        status: "published",
      },
      {
        id: makeUuid("10000000", 14),
        instructorId: inst2Id,
        category: "Web Engineering",
        title: "Frontend Accessibility & Design Systems",
        description: "Semantic HTML, ARIA landmarks, keyboard navigation, and accessible React component architecture.",
        status: "published",
      },
      // 4 Draft / Unpublished courses (must NEVER leak onto public Catalog!)
      {
        id: makeUuid("10000000", 15),
        instructorId: inst1Id,
        category: "Python & AI",
        title: "[DRAFT] Advanced LLM Fine-Tuning",
        description: "Unpublished internal draft course for instructor review.",
        status: "draft",
      },
      {
        id: makeUuid("10000000", 16),
        instructorId: inst2Id,
        category: "Databases",
        title: "[DRAFT] Distributed Consensus & Raft",
        description: "Unpublished draft curriculum under construction.",
        status: "draft",
      },
      {
        id: makeUuid("10000000", 17),
        instructorId: inst3Id,
        category: "Systems & C++",
        title: "[UNPUBLISHED] Kernel Module Workshop",
        description: "Temporarily unpublished course.",
        status: "draft",
      },
      {
        id: makeUuid("10000000", 18),
        instructorId: inst1Id,
        category: "Cloud & DevOps",
        title: "[UNPUBLISHED] Kubernetes Operators",
        description: "Temporarily unpublished course.",
        status: "draft",
      },
    ];

    for (const c of courseSpecs) {
      const catId = catMap.get(c.category) ?? null;
      const prereqs = c.prerequisites ?? null;
      await sql`
        INSERT INTO courses (id, instructor_id, category_id, title, description, prerequisites, status)
        VALUES (${c.id}, ${c.instructorId}, ${catId}, ${c.title}, ${c.description}, ${prereqs}, ${c.status})
        ON CONFLICT (id) DO UPDATE SET
          instructor_id = EXCLUDED.instructor_id,
          category_id = EXCLUDED.category_id,
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          prerequisites = EXCLUDED.prerequisites,
          status = EXCLUDED.status
      `;
    }
    console.log(`✅ Courses seeded: ${courseSpecs.length} (14 published, 4 draft/unpublished)`);

    // -------------------------------------------------------------------------
    // 4. CHAPTERS, LESSONS & MARKDOWN MATERIALS (is_rag_source = true)
    // -------------------------------------------------------------------------
    const curriculum: Array<{
      courseId: string;
      chapters: Array<{
        title: string;
        lessons: Array<{ title: string; markdown: string }>;
      }>;
    }> = [
      {
        courseId: COURSE_A_ID,
        chapters: [
          {
            title: "Searching & Complexity Analysis",
            lessons: [
              {
                title: "Asymptotic Notation & Big-O",
                markdown: `# Asymptotic Notation & Big-O

## Core Concepts
Big-O notation describes the **upper bound** of an algorithm's growth rate as input size \`n\` approaches infinity.

- \`O(1)\`: Constant time (hash table lookup, array indexing).
- \`O(log n)\`: Logarithmic time (binary search on a sorted array).
- \`O(n)\`: Linear time (single pass scan).
- \`O(n log n)\`: Linearithmic time (merge sort, heapsort).

\`\`\`python
def constant_lookup(arr, idx):
    return arr[idx]
\`\`\``,
              },
              {
                title: "Binary Search & Monotonic Predicates",
                markdown: `# Binary Search & Monotonic Predicates

## Why Binary Search Runs in O(log n)
Binary search halves the remaining search interval \`[lo, hi]\` at every step, requiring at most \`ceil(log2(n))\` comparisons in the worst case.

## Safe Midpoint Formula
To prevent 32-bit integer overflow in C++ or Java, always compute:
\`\`\`cpp
int mid = lo + (hi - lo) / 2;
\`\`\`

- Precondition: The array or predicate space must be **monotonic** (sorted).
- Space complexity: \`O(1)\` iteratively, \`O(log n)\` recursively.`,
              },
              {
                title: "Two Pointers & Sliding Window",
                markdown: `# Two Pointers & Sliding Window

## Pattern Overview
Sliding window maintains a dynamic subarray \`[left, right]\` to solve contiguous range problems in \`O(n)\` time instead of \`O(n^2)\`.

- Expand \`right\` to include new elements.
- Shrink \`left\` whenever the window constraint is violated.`,
              },
            ],
          },
          {
            title: "Dynamic Programming & Stacks",
            lessons: [
              {
                title: "Memoization vs Tabulation",
                markdown: `# Memoization vs Tabulation

## Key Properties of Dynamic Programming
A problem is suited for Dynamic Programming when it exhibits:
1. **Optimal Substructure**: Optimal solution can be constructed from optimal subproblem solutions.
2. **Overlapping Subproblems**: The same subproblems are recomputed repeatedly.

\`\`\`python
def fib(n):
    dp = [0, 1]
    for i in range(2, n + 1):
        dp.append(dp[-1] + dp[-2])
    return dp[n]
\`\`\``,
              },
              {
                title: "Longest Valid Parentheses with Stack",
                markdown: `# Longest Valid Parentheses with Stack

## O(n) Stack Algorithm
Push \`-1\` as a sentinel base index onto the stack:
- When seeing \`'(\'\`, push its index.
- When seeing \`')\'\`, pop the top index; if empty push current index as new base, else update \`best = max(best, i - stack[-1])\`.`,
              },
              {
                title: "0/1 Knapsack Optimization",
                markdown: `# 0/1 Knapsack Optimization

## Space Compression to O(W)
Iterating capacity \`w\` **backwards** from \`W\` down to \`weight[i]\` lets us reuse a 1D DP array safely without reusing the same item twice.`,
              },
            ],
          },
          {
            title: "Graph Traversal",
            lessons: [
              {
                title: "Breadth-First Search (BFS)",
                markdown: `# Breadth-First Search (BFS)

## Shortest Path in Unweighted Graphs
BFS explores vertices layer by layer using a FIFO **Queue**, guaranteeing the minimum number of edges from the source in \`O(V + E)\` time.`,
              },
              {
                title: "Depth-First Search (DFS) & Cycle Detection",
                markdown: `# Depth-First Search (DFS) & Cycle Detection

## Three-Color Marking
Use \`WHITE\` (unvisited), \`GRAY\` (in current recursion stack), and \`BLACK\` (finished) to detect back-edges (cycles) in directed graphs in \`O(V + E)\`.`,
              },
              {
                title: "Topological Sorting (Kahn's Algorithm)",
                markdown: `# Topological Sorting

## DAG Ordering
A Directed Acyclic Graph (DAG) admits a topological order found by repeatedly removing vertices with **in-degree 0** using a queue.`,
              },
            ],
          },
        ],
      },
      {
        courseId: COURSE_B_ID,
        chapters: [
          {
            title: "Storage Engines & Indexing",
            lessons: [
              {
                title: "B-Tree Pages & Slotted Layout",
                markdown: `# B-Tree Pages & Slotted Layout

## PostgreSQL 8KB Pages
PostgreSQL stores heap and B-Tree index tuples inside fixed **8KB pages** using a slotted-page header with line pointers growing forward and tuple data growing backward.`,
              },
              {
                title: "Write-Ahead Logging (WAL)",
                markdown: `# Write-Ahead Logging (WAL)

## Durability & Crash Recovery
Under the **WAL protocol**, every page modification is first flushed to sequential WAL segments (\`pg_wal\`) before dirty buffers are written to data files, guaranteeing ACID durability and fast crash recovery.`,
              },
              {
                title: "Vacuum & Dead Tuples",
                markdown: `# Vacuum & Dead Tuples

## Preventing Transaction ID Wraparound
\`AUTOVACUUM\` reclaims space from dead tuples left by updates/deletes and freezes old transaction IDs (\`xmin\`) to prevent XID wraparound.`,
              },
            ],
          },
          {
            title: "Concurrency Control & MVCC",
            lessons: [
              {
                title: "MVCC Snapshots in PostgreSQL",
                markdown: `# MVCC Snapshots in PostgreSQL

## Readers Never Block Writers
Multi-Version Concurrency Control (**MVCC**) stores row versions tagged with \`xmin\` and \`xmax\` transaction IDs so concurrent SELECT queries read a consistent snapshot without blocking concurrent UPDATEs.`,
              },
              {
                title: "Isolation Levels & Phantom Reads",
                markdown: `# Isolation Levels & Phantom Reads

## Read Committed vs Serializable
PostgreSQL defaults to **Read Committed**, supports **Repeatable Read** via snapshot isolation, and implements **Serializable** using Serializable Snapshot Isolation (SSI).`,
              },
              {
                title: "Query Planner & EXPLAIN ANALYZE",
                markdown: `# Query Planner & EXPLAIN ANALYZE

## Cost-Based Optimization
The planner estimates startup and total cost using \`pg_statistic\` histograms to choose between Sequential Scan, Index Scan, and Hash/Merge/Nested Loop Joins.`,
              },
            ],
          },
        ],
      },
      {
        courseId: COURSE_C_ID,
        chapters: [
          {
            title: "Modern C++ Memory Management",
            lessons: [
              {
                title: "RAII & Deterministic Destruction",
                markdown: `# RAII & Deterministic Destruction\n\nResource Acquisition Is Initialization ties heap memory, file descriptors, and mutex locks to stack object lifetimes.`,
              },
              {
                title: "Smart Pointers: unique_ptr & shared_ptr",
                markdown: `# Smart Pointers\n\nPrefer \`std::unique_ptr\` for single ownership with zero runtime overhead over raw \`new\`/\`delete\`.`,
              },
              {
                title: "Move Semantics & Perfect Forwarding",
                markdown: `# Move Semantics\n\nRvalue references (\`T&&\`) transfer ownership of internal buffers without deep copying.`,
              },
            ],
          },
          {
            title: "Concurrency & Sandboxing",
            lessons: [
              {
                title: "Threads, Mutexes & Deadlock Avoidance",
                markdown: `# Threads & Mutexes\n\nUse \`std::scoped_lock\` to acquire multiple mutexes atomically without deadlock.`,
              },
              {
                title: "Fast Modular Arithmetic in C++",
                markdown: `# Fast Modular Arithmetic\n\nUse \`__int128\` for intermediate modular multiplication when moduli exceed \`2^31 - 1\`.`,
              },
              {
                title: "Linux Resource Limits (ulimit & prlimit)",
                markdown: `# Linux Resource Limits\n\nEnforce \`RLIMIT_AS\`, \`RLIMIT_NPROC\`, and \`RLIMIT_FSIZE\` to bound untrusted child processes.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 4),
        chapters: [
          {
            title: "NumPy & Feature Engineering",
            lessons: [
              {
                title: "Vectorized Operations in NumPy",
                markdown: `# Vectorized Operations in NumPy\n\nVectorization replaces explicit Python \`for\` loops with C-backed contiguous array operations, achieving 10x–100x speedups. Always verify array shapes and broadcasting rules before matrix multiplication (\`@\`).`,
              },
              {
                title: "Train/Validation Split & Data Leakage",
                markdown: `# Preventing Data Leakage\n\nFit scalers, encoders, and imputers **only** on the training split (\`fit_transform\`), then apply \`transform\` to validation and test sets so target statistics never leak into evaluation.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 5),
        chapters: [
          {
            title: "Full-Stack TypeScript Architecture",
            lessons: [
              {
                title: "JWT Auth & HttpOnly Refresh Cookies",
                markdown: `# JWT & HttpOnly Refresh Cookies\n\nKeep short-lived access tokens in memory or headers and store refresh tokens in \`HttpOnly\`, \`SameSite=Lax\` cookies to protect sessions from XSS exfiltration.`,
              },
              {
                title: "API Envelopes & Playwright E2E Verification",
                markdown: `# API Envelopes & E2E Testing\n\nStandardize REST responses with \`{ success, data }\` and \`{ error: { code, message } }\` envelopes, and verify critical user flows end-to-end with Playwright.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 6),
        chapters: [
          {
            title: "Containers & CI/CD",
            lessons: [
              {
                title: "Multi-Stage Docker Builds",
                markdown: `# Multi-Stage Docker Builds\n\nSeparate build-time toolchains from minimal runtime images (\`COPY --from=builder\`) to shrink image size, reduce attack surface, and speed up container cold starts.`,
              },
              {
                title: "Linux cgroups & Container Memory Caps",
                markdown: `# cgroups & Memory Caps\n\nUnder strict 512 MiB memory limits (\`--memory="512m"\`), monitor \`memory.peak\` in cgroup v2 and cap worker concurrency to avoid OOM kills (exit 137).`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 7),
        chapters: [
          {
            title: "Shortest Paths & MST",
            lessons: [
              {
                title: "Dijkstra's Algorithm with Min-Heap",
                markdown: `# Dijkstra's Algorithm\n\nFor graphs with non-negative edge weights, Dijkstra finds single-source shortest paths in \`O((V + E) log V)\` using a priority queue (\`min-heap\`). Negative edges break the greedy invariant.`,
              },
              {
                title: "Kruskal's MST & Disjoint Set Union",
                markdown: `# Kruskal's Algorithm & DSU\n\nSort edges by weight and greedily unite components using Disjoint Set Union (Union-Find) with path compression and union by rank in near-constant \`O(alpha(V))\` amortized time per operation.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 8),
        chapters: [
          {
            title: "PostgreSQL Query Planner",
            lessons: [
              {
                title: "Reading EXPLAIN ANALYZE",
                markdown: `# Reading EXPLAIN ANALYZE\n\nCompare \`actual rows\` vs \`estimated rows\` and inspect \`Seq Scan\`, \`Index Scan\`, and \`Buffers: shared hit/read\` to locate missing indexes or stale planner statistics.`,
              },
              {
                title: "Composite & Partial Indexes",
                markdown: `# Composite & Partial Indexes\n\nOrder composite index columns by equality predicates first and range predicates second. Use partial indexes (\`WHERE status = 'published'\`) to keep index size small.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 9),
        chapters: [
          {
            title: "Process Isolation & Signals",
            lessons: [
              {
                title: "Process Groups & Timeout Cleanup",
                markdown: `# Process Groups & Timeout Cleanup\n\nSpawn untrusted child processes in their own process group (\`setsid\`) so on timeout (\`TLE\`) you can send \`SIGKILL\` to \`-pgid\` and clean up all descendant processes without leaving orphans.`,
              },
              {
                title: "Environment Sanitization",
                markdown: `# Environment Sanitization\n\nNever inherit \`process.env\` into untrusted subprocesses. Pass an explicit minimal allowlist (\`PATH\`, \`LANG\`, \`HOME=/tmp\`) so secrets like \`DATABASE_URL\` and API keys are never exposed.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 10),
        chapters: [
          {
            title: "RAG Architecture & Guardrails",
            lessons: [
              {
                title: "Markdown Chunking & pgvector Search",
                markdown: `# Markdown Chunking & pgvector\n\nSplit Markdown documents along heading boundaries with overlapping token/word windows, store L2-normalized embeddings in \`pgvector\`, and filter every similarity query by \`course_id\` and active source versions.`,
              },
              {
                title: "Grounded Citations & Out-of-Scope Refusal",
                markdown: `# Grounded Citations & OOS Refusal\n\nVerify every cited \`chunkId\` and exact quote against retrieved server-side chunks. When similarity falls below \`RAG_MIN_SCORE\` or evidence is missing, return \`out_of_scope\` with zero fabricated citations.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 11),
        chapters: [
          {
            title: "OWASP API Defense",
            lessons: [
              {
                title: "Preventing IDOR & Broken Access Control",
                markdown: `# Preventing IDOR\n\nNever trust \`userId\` or \`role\` from a request body. Derive identity from verified server-side JWT/session claims and enforce resource ownership checks on every read, update, and delete endpoint.`,
              },
              {
                title: "XSS & SQL Injection Prevention",
                markdown: `# XSS & SQL Injection Prevention\n\nUse parameterized SQL queries instead of string concatenation, sanitize rendered Markdown/HTML, and avoid \`dangerouslySetInnerHTML\` on untrusted user input.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 12),
        chapters: [
          {
            title: "Reliable Job Queues",
            lessons: [
              {
                title: "Transactional Outbox & Idempotency",
                markdown: `# Transactional Outbox Pattern\n\nPersist outbox events in the same database transaction as domain state changes, then dispatch jobs with deterministic \`jobId\` / \`Idempotency-Key\` headers so retries never create duplicate side effects.`,
              },
              {
                title: "BullMQ Lock Duration & Backoff",
                markdown: `# BullMQ Lock Duration & Backoff\n\nSet \`lockDuration\` higher than worst-case CPU-throttled job runtime (e.g., \`180000ms\` on 0.1 vCPU) to prevent false stalled-job retries, and use exponential backoff with jitter for webhook callbacks.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 13),
        chapters: [
          {
            title: "Core DP Patterns",
            lessons: [
              {
                title: "Longest Increasing Subsequence (LIS)",
                markdown: `# Longest Increasing Subsequence\n\nStandard DP computes LIS in \`O(n^2)\`, while maintaining a monotonic \`tails\` array with binary search (\`lower_bound\`) reduces complexity to \`O(n log n)\`.`,
              },
              {
                title: "Bitmask DP for Small Subsets",
                markdown: `# Bitmask DP\n\nWhen \`n <= 20\`, represent visited subsets as an integer bitmask \`0..(1 << n) - 1\` to solve Traveling Salesperson (TSP) and subset-partition problems cleanly.`,
              },
            ],
          },
        ],
      },
      {
        courseId: makeUuid("10000000", 14),
        chapters: [
          {
            title: "Accessible UI Engineering",
            lessons: [
              {
                title: "Semantic HTML & ARIA Roles",
                markdown: `# Semantic HTML & ARIA\n\nPrefer native \`<button>\`, \`<nav>\`, \`<main>\`, and \`<label>\` elements over clickable \`<div>\`s, and use \`role="alert"\` for urgent inline validation errors.`,
              },
              {
                title: "Keyboard Navigation & Focus Management",
                markdown: `# Keyboard Navigation\n\nEnsure dialogs trap focus cleanly, close on \`Escape\`, and restore focus to the trigger element when dismissed.`,
              },
            ],
          },
        ],
      },
    ];

    const courseLessonsMap = new Map<string, string[]>();
    const seededRagMaterialIds: string[] = [];
    let chSeq = 1;
    let lesSeq = 1;
    let matSeq = 1;

    for (const block of curriculum) {
      const lessonIds: string[] = [];
      for (let ci = 0; ci < block.chapters.length; ci++) {
        const ch = block.chapters[ci];
        const chId = makeUuid("20000000", chSeq++);
        await sql`
          INSERT INTO chapters (id, course_id, title, order_index)
          VALUES (${chId}, ${block.courseId}, ${ch.title}, ${ci + 1})
          ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, order_index = EXCLUDED.order_index
        `;
        for (let li = 0; li < ch.lessons.length; li++) {
          const les = ch.lessons[li];
          const lesId = makeUuid("30000000", lesSeq++);
          lessonIds.push(lesId);
          await sql`
            INSERT INTO lessons (id, chapter_id, title, order_index)
            VALUES (${lesId}, ${chId}, ${les.title}, ${li + 1})
            ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, order_index = EXCLUDED.order_index
          `;
          const matId = makeUuid("40000000", matSeq++);
          seededRagMaterialIds.push(matId);
          await sql`
            INSERT INTO materials (id, lesson_id, title, type, text_content, is_rag_source)
            VALUES (${matId}, ${lesId}, ${`${les.title} — Study Guide`}, 'markdown', ${les.markdown}, true)
            ON CONFLICT (id) DO UPDATE SET
              title = EXCLUDED.title,
              text_content = EXCLUDED.text_content,
              is_rag_source = true
          `;
        }
      }
      courseLessonsMap.set(block.courseId, lessonIds);
    }
    console.log(`✅ Curriculum seeded: ${chSeq - 1} chapters, ${lesSeq - 1} lessons, ${matSeq - 1} RAG-ready Markdown materials`);

    // -------------------------------------------------------------------------
    // 5. ENROLLMENTS WITH DIVERSE PROGRESS (not enrolled, in progress, 100%)
    // -------------------------------------------------------------------------
    const courseALessons = courseLessonsMap.get(COURSE_A_ID)!;
    const courseBLessons = courseLessonsMap.get(COURSE_B_ID)!;

    // Learners 0..11 enrolled in Course A (learners 12..15 remain NOT enrolled!)
    for (let i = 0; i < 12; i++) {
      const lid = learnerIds[i];
      const completed = i >= 7; // 5 completed (100%), 7 in-progress
      const lastLessonId = completed
        ? courseALessons[courseALessons.length - 1]
        : courseALessons[Math.min(i % 4, courseALessons.length - 1)];
      await sql`
        INSERT INTO enrollments (learner_id, course_id, last_accessed_lesson_id)
        VALUES (${lid}, ${COURSE_A_ID}, ${lastLessonId})
        ON CONFLICT (learner_id, course_id) DO UPDATE SET
          last_accessed_lesson_id = EXCLUDED.last_accessed_lesson_id
      `;
    }
    // Also enroll first 4 learners in Course B
    for (let i = 0; i < 4; i++) {
      await sql`
        INSERT INTO enrollments (learner_id, course_id, last_accessed_lesson_id)
        VALUES (${learnerIds[i]}, ${COURSE_B_ID}, ${courseBLessons[i === 0 ? courseBLessons.length - 1 : 0]})
        ON CONFLICT (learner_id, course_id) DO UPDATE SET
          last_accessed_lesson_id = EXCLUDED.last_accessed_lesson_id
      `;
    }
    console.log("✅ Enrollments seeded (not enrolled, in-progress, and 100% completed cohorts)");

    // -------------------------------------------------------------------------
    // 6. DISCUSSIONS (24 total: 12 parent comments + 12 nested replies)
    // -------------------------------------------------------------------------
    const firstLessonA = courseALessons[0];
    const secondLessonA = courseALessons[1];
    let discSeq = 1;
    for (let i = 0; i < 12; i++) {
      const targetLesson = i < 6 ? firstLessonA : secondLessonA;
      const parentId = makeUuid("50000000", discSeq++);
      const authorId = learnerIds[i % 10];
      await sql`
        INSERT INTO discussions (id, lesson_id, user_id, parent_id, text_content)
        VALUES (
          ${parentId},
          ${targetLesson},
          ${authorId},
          NULL,
          ${`Question #${i + 1}: Could you clarify how to choose between O(log n) binary search and hash lookup for this problem?`}
        )
        ON CONFLICT (id) DO NOTHING
      `;
      const replyId = makeUuid("50000000", discSeq++);
      const replierId = i % 2 === 0 ? inst1Id : learnerIds[(i + 1) % 10];
      await sql`
        INSERT INTO discussions (id, lesson_id, user_id, parent_id, text_content)
        VALUES (
          ${replyId},
          ${targetLesson},
          ${replierId},
          ${parentId},
          ${i % 2 === 0
            ? `Great question! Use Binary Search when data is sorted and you need range/predecessor queries; use a Hash Map for O(1) exact lookups.`
            : `I tested both in the coding sandbox and Binary Search used less memory on large sorted arrays!`}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    }
    console.log(`✅ Discussions seeded: ${discSeq - 1} (12 parent comments + 12 nested replies)`);

    // -------------------------------------------------------------------------
    // 7. CONTENT REPORTS (6 reports across pending, resolved, dismissed)
    // -------------------------------------------------------------------------
    const reportSpecs: Array<{
      id: string;
      reporterId: string;
      targetType: "course" | "lesson" | "discussion";
      targetId: string;
      reason: string;
      status: "pending" | "resolved" | "dismissed";
    }> = [
      {
        id: makeUuid("60000000", 1),
        reporterId: learnerIds[1],
        targetType: "course",
        targetId: COURSE_A_ID,
        reason: "Outdated or incorrect information — Please add Python 3.12 type hint note.",
        status: "pending",
      },
      {
        id: makeUuid("60000000", 2),
        reporterId: learnerIds[2],
        targetType: "lesson",
        targetId: secondLessonA,
        reason: "Broken media or formatting — Code block indentation on line 4.",
        status: "pending",
      },
      {
        id: makeUuid("60000000", 3),
        reporterId: learnerIds[3],
        targetType: "discussion",
        targetId: makeUuid("50000000", 1),
        reason: "Spam or off-topic content — Duplicate promotional link removed.",
        status: "resolved",
      },
      {
        id: makeUuid("60000000", 4),
        reporterId: learnerIds[4],
        targetType: "course",
        targetId: COURSE_B_ID,
        reason: "Inappropriate or offensive content — Reviewed and remediated.",
        status: "resolved",
      },
      {
        id: makeUuid("60000000", 5),
        reporterId: learnerIds[5],
        targetType: "lesson",
        targetId: firstLessonA,
        reason: "Other — False alarm submitted during learner testing.",
        status: "dismissed",
      },
      {
        id: makeUuid("60000000", 6),
        reporterId: learnerIds[6],
        targetType: "course",
        targetId: COURSE_C_ID,
        reason: "Copyright violation — Verified as original HCMUT lecture notes.",
        status: "dismissed",
      },
    ];
    for (const r of reportSpecs) {
      await sql`
        INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, status)
        VALUES (${r.id}, ${r.reporterId}, ${r.targetType}, ${r.targetId}, ${r.reason}, ${r.status})
        ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason
      `;
    }
    console.log(`✅ Content reports seeded: ${reportSpecs.length} (2 pending, 2 resolved, 2 dismissed)`);

    // -------------------------------------------------------------------------
    // 8. M3 ASSESSMENT (Single-choice + Multiple-choice + Python + C++)
    // -------------------------------------------------------------------------
    const inst1Password =
      process.env.E2E_DEMO_INSTRUCTOR_1_PASSWORD || "M1TRjtsm215LrK7oeWeeNXVrxVQSF1duaA1!";
    const loginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "e2e-instructor1@lurnkode.test",
        password: inst1Password,
      }),
    });
    if (loginRes.ok) {
      const loginJson = (await loginRes.json()) as { data?: { accessToken?: string } };
      const token = loginJson.data?.accessToken;
      if (token) {
        const headers = {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        };
        const existingListRes = await fetch(
          `${API_URL}/api/v1/assessments/learner/assessments/course/${COURSE_A_ID}`,
          { headers },
        );
        const existingList = existingListRes.ok ? ((await existingListRes.json()) as Array<{ title?: string }>) : [];
        const alreadyExists = Array.isArray(existingList) && existingList.some((a) => a.title === "Algorithms Mastery — Comprehensive Lab");
        if (!alreadyExists) {
          const createRes = await fetch(`${API_URL}/api/v1/assessments/instructor/assessments`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              courseId: COURSE_A_ID,
              title: "Algorithms Mastery — Comprehensive Lab",
              description:
                "Evaluates Big-O complexity (Single-choice), DP properties (Multiple-choice), Longest Valid Parentheses (Python 3), and Fast Modular Exponentiation (C++20).",
              maxAttempts: 3,
              timeLimitSec: 1800,
            }),
          });
          if (createRes.ok) {
            const created = (await createRes.json()) as { id: string };
            // Q1: Single-choice
            await fetch(`${API_URL}/api/v1/assessments/instructor/assessments/${created.id}/items`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                type: "mcq",
                title: "Binary Search Time Complexity",
                prompt: "What is the worst-case time complexity of iterative Binary Search on a sorted array of size n?",
                points: 5,
                sortOrder: 1,
                mcqPayload: {
                  mcqType: "single",
                  options: [
                    { id: "s1", text: "O(1)" },
                    { id: "s2", text: "O(log n)" },
                    { id: "s3", text: "O(n)" },
                    { id: "s4", text: "O(n log n)" },
                  ],
                  correctOptionIds: ["s2"],
                },
              }),
            });
            // Q2: Multiple-choice
            await fetch(`${API_URL}/api/v1/assessments/instructor/assessments/${created.id}/items`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                type: "mcq",
                title: "Dynamic Programming Properties",
                prompt: "Select ALL key properties required for Dynamic Programming to apply:",
                points: 5,
                sortOrder: 2,
                mcqPayload: {
                  mcqType: "multiple",
                  options: [
                    { id: "m1", text: "Optimal Substructure" },
                    { id: "m2", text: "Overlapping Subproblems" },
                    { id: "m3", text: "Randomized Pivot Selection" },
                    { id: "m4", text: "Strictly O(1) Memory" },
                  ],
                  correctOptionIds: ["m1", "m2"],
                },
              }),
            });
            // Q3: Python Programming (4 public + 6 hidden = 10 test cases)
            await fetch(`${API_URL}/api/v1/assessments/instructor/assessments/${created.id}/items`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                type: "programming",
                title: "Longest Valid Parentheses (Python)",
                prompt: "Read a string of '(' and ')' from stdin and print the length of the longest valid parentheses substring.",
                points: 10,
                sortOrder: 3,
                programmingPayload: {
                  language: "python",
                  starterCode: "import sys\ns = sys.stdin.readline().strip()\n# Print integer answer\n",
                  limits: { cpu: 1, memoryMb: 128, timeoutMs: 2000 },
                  hiddenTestCases: [
                    { id: "a_py_pub1", input: ")()())\n", expectedOutput: "4", hidden: false, weight: 1 },
                    { id: "a_py_pub2", input: "(()\n", expectedOutput: "2", hidden: false, weight: 1 },
                    { id: "a_py_pub3", input: "((()))\n", expectedOutput: "6", hidden: false, weight: 1 },
                    { id: "a_py_pub4", input: ")(\n", expectedOutput: "0", hidden: false, weight: 1 },
                    { id: "a_py_hid1", input: "(()(((()\n", expectedOutput: "2", hidden: true, weight: 1 },
                    { id: "a_py_hid2", input: "((((((\n", expectedOutput: "0", hidden: true, weight: 1 },
                    { id: "a_py_hid3", input: "()(()\n", expectedOutput: "2", hidden: true, weight: 1 },
                    { id: "a_py_hid4", input: "(()())(()\n", expectedOutput: "6", hidden: true, weight: 1 },
                    { id: "a_py_hid5", input: ")(()())())(\n", expectedOutput: "8", hidden: true, weight: 1 },
                    { id: "a_py_hid6", input: `${"()".repeat(5000)}\n`, expectedOutput: "10000", hidden: true, weight: 1 },
                  ],
                },
              }),
            });
            // Q4: C++ Programming (4 public + 6 hidden = 10 test cases)
            await fetch(`${API_URL}/api/v1/assessments/instructor/assessments/${created.id}/items`, {
              method: "POST",
              headers,
              body: JSON.stringify({
                type: "programming",
                title: "Fast Modular Exponentiation (C++)",
                prompt: "Read three integers a, b, m from stdin and print (a^b) mod m.",
                points: 10,
                sortOrder: 4,
                programmingPayload: {
                  language: "cpp",
                  starterCode:
                    "#include <iostream>\nusing namespace std;\nint main() {\n  long long a, b, m;\n  if (cin >> a >> b >> m) {\n    // TODO\n  }\n  return 0;\n}\n",
                  limits: { cpu: 1, memoryMb: 128, timeoutMs: 2000 },
                  hiddenTestCases: [
                    { id: "a_cpp_pub1", input: "2 10 1000\n", expectedOutput: "24", hidden: false, weight: 1 },
                    { id: "a_cpp_pub2", input: "3 0 7\n", expectedOutput: "1", hidden: false, weight: 1 },
                    { id: "a_cpp_pub3", input: "5 3 13\n", expectedOutput: "8", hidden: false, weight: 1 },
                    { id: "a_cpp_pub4", input: "7 1 10\n", expectedOutput: "7", hidden: false, weight: 1 },
                    { id: "a_cpp_hid1", input: "0 0 1\n", expectedOutput: "0", hidden: true, weight: 1 },
                    { id: "a_cpp_hid2", input: "0 5 100\n", expectedOutput: "0", hidden: true, weight: 1 },
                    { id: "a_cpp_hid3", input: "10 9 1000000007\n", expectedOutput: "1000000000", hidden: true, weight: 1 },
                    { id: "a_cpp_hid4", input: "2 60 1000000007\n", expectedOutput: "536396504", hidden: true, weight: 1 },
                    { id: "a_cpp_hid5", input: "123456789 987654321 1000000007\n", expectedOutput: "652541198", hidden: true, weight: 1 },
                    { id: "a_cpp_hid6", input: "999999999989 999999999989 1000000007\n", expectedOutput: "936996052", hidden: true, weight: 1 },
                  ],
                },
              }),
            });
            await fetch(`${API_URL}/api/v1/assessments/instructor/assessments/${created.id}/publish`, {
              method: "POST",
              headers,
              body: JSON.stringify({}),
            });
            console.log(`✅ M3 Assessment seeded & published: ${created.id}`);
          }
        } else {
          console.log("✅ M3 Assessment already exists (idempotent skip)");
        }
      }
    } else {
      console.warn("⚠️ Could not log in Instructor 1 to seed M3 assessment:", loginRes.status);
    }

    // -------------------------------------------------------------------------
    // 9. M4 RAG REINDEX FOR ALL SEEDED PUBLISHED MATERIALS (IDEMPOTENT)
    // -------------------------------------------------------------------------
    let indexedCount = 0;
    let unchangedCount = 0;
    let failedReindexCount = 0;
    for (const materialId of seededRagMaterialIds) {
      const reindexRes = await fetch(`${RAG_URL}/internal/rag/reindex`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-service-key": INTERNAL_KEY,
        },
        body: JSON.stringify({ materialId }),
      }).catch(() => null);
      if (reindexRes && reindexRes.ok) {
        const body = (await reindexRes.json().catch(() => ({}))) as { status?: string; chunks?: number };
        if (body.status === "unchanged") {
          unchangedCount++;
        } else {
          indexedCount++;
          console.log(`✅ M4 RAG indexed material ${materialId} (${body.chunks ?? "?"} chunks)`);
          await new Promise((r) => setTimeout(r, 150));
        }
      } else {
        failedReindexCount++;
        console.warn(`⚠️ M4 RAG reindex for ${materialId} returned: ${reindexRes?.status ?? "unreachable"}`);
      }
    }
    console.log(
      `✅ M4 RAG reindex summary: ${indexedCount} newly indexed, ${unchangedCount} unchanged, ${failedReindexCount} failed (out of ${seededRagMaterialIds.length} materials)`,
    );

    console.log("🎉 Production-scale seed complete!");
    void admin1Id;
    void admin2Id;
    void instructorIds;
  } finally {
    await sql.close();
  }
}

main().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});

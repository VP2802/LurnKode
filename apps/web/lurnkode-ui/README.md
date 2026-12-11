# LurnKode Web UI (`lurnkode-ui`)

Frontend application for **LurnKode (CO3103, HK261, HCMUT)** — an AI-assisted programming-learning LMS with course-grounded RAG tutoring, MCQ & coding assessments, Docker Sandbox execution, and role-based portals for Learners, Instructors, and Administrators.

## Tech Stack

- **Runtime & Package Manager:** Bun (`bun install`, `bun dev`, `bun test`)
- **Framework:** Next.js `^16.5.1` (App Router, React Server Components), React `19.3.0`, TypeScript `^5` (`strict: true`)
- **Styling & UI:** Tailwind CSS `^4`, shadcn/ui (`base-nova`), `@base-ui/react`, `class-variance-authority`, `cn`, `lucide-react`
- **Testing:** `bun test` + `@testing-library/react` + `happy-dom` (Unit & Component), `@playwright/test` (E2E)

## Project Structure

```text
apps/web/lurnkode-ui/
├── app/
│   ├── admin/                  # Admin portal (Categories, Reports, Learning Stats)
│   ├── api/backend/[...path]/  # Same-origin proxy to M1/M2/M3/M4 backend + cookie rewrite
│   ├── auth/                   # /auth/login, /auth/register
│   ├── course/                 # /course/catalog, /course/[courseId]
│   ├── learn/                  # /learn, /learn/[courseId]/[lessonId]
│   └── studio/                 # Instructor Studio (/studio/courses, quizzes)
├── components/
│   ├── admin/                  # Admin management components
│   ├── auth/                   # RouteGuard & auth helpers
│   ├── course/                 # Course cards, curriculum, leave & report dialogs
│   ├── layout/                 # Header, sidebar, user menu, notification bell
│   ├── learn/                  # Lesson player, MCQ quiz, Code Judge, AI Tutor
│   ├── studio/                 # Course builder, quiz builder, submissions dialog
│   └── ui/                     # shadcn/ui base-nova primitives
├── data/                       # Server/client data fetchers (courses, details)
├── docs/                       # User Guide & UI documentation
├── lib/
│   ├── api/                    # apiClient<T>, DTOs, adapters, domain API modules
│   ├── auth-context.tsx        # AuthProvider & useAuth
│   └── auth-routing.ts         # Role-based default routes & safe redirect checks
├── tests/e2e/                  # Playwright E2E smoke tests (*.e2e.ts)
└── types/                      # UI ViewModel interfaces
```

## Environment Variables

Create `.env` (or `.env.local`) from `.env.example`:

| Variable | Scope | Description | Default |
|---|---|---|---|
| `API_URL` | Server | Upstream URL for `/api/backend/[...path]` proxy (M1/M2/M3) | `http://localhost:8000` |
| `NEXT_PUBLIC_API_URL` | Client/Server | Optional explicit API base URL (browser defaults to same-origin `/api/backend`) | `/api/backend` |
| `NEXT_PUBLIC_ASSESSMENT_API_URL` | Client | Optional override for M3/M6 Assessment & Judge API | Uses `API_URL` proxy |
| `NEXT_PUBLIC_RAG_API_URL` | Client | Optional direct/gateway URL for M4 RAG AI Tutor service | `/api/v1/rag` (via proxy) |
| `INTERNAL_RAG_API_URL` | Server | Server-side URL for M4 RAG AI Tutor service | Falls back to `NEXT_PUBLIC_RAG_API_URL` |

### Optional E2E Test Environment Variables

| Variable | Description |
|---|---|
| `E2E_BASE_URL` | Target UI URL (defaults to `http://localhost:3000`) |
| `E2E_SKIP_WEB_SERVER` | Set `1` if the Next.js server is already running externally |
| `E2E_LEARNER_EMAIL` / `E2E_LEARNER_PASSWORD` | Learner test account credentials |
| `E2E_INSTRUCTOR_EMAIL` / `E2E_INSTRUCTOR_PASSWORD` | Instructor test account credentials |
| `E2E_COURSE_ID` / `E2E_LESSON_ID` | Target course & lesson IDs for assessment and AI Tutor E2E flows |

## Common Commands

> Always use `bun` instead of `npm` / `npx`.

```bash
# Install dependencies
bun install

# Start development server
bun dev

# Type-check with TypeScript
bunx tsc --noEmit

# Run ESLint
bun run lint

# Build production bundle
bun run build

# Run unit & component tests (bun test)
bun test

# Run Playwright E2E smoke tests
bun run test:e2e
```

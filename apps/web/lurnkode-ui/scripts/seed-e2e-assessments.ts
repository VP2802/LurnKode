import { readFile } from "node:fs/promises";
import path from "node:path";

const API_URL = (process.env.API_URL || "http://localhost:8000").replace(/\/+$/, "");

async function loadDemoInstructorCredentials(): Promise<{
  email: string;
  password: string;
}> {
  const envPath = path.resolve(process.cwd(), "../../api/.env.demo-accounts");
  const raw = await readFile(envPath, "utf8");
  const map: Record<string, string> = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    map[key] = value;
  }

  const email =
    process.env.E2E_INSTRUCTOR_EMAIL ||
    map.E2E_DEMO_INSTRUCTOR_1_EMAIL ||
    "e2e-instructor1@lurnkode.test";
  const password =
    process.env.E2E_INSTRUCTOR_PASSWORD || map.E2E_DEMO_INSTRUCTOR_1_PASSWORD;

  if (!password) {
    throw new Error(`Missing instructor password in ${envPath}`);
  }
  return { email, password };
}

async function apiRequest<T>(
  endpoint: string,
  options: RequestInit & { token?: string } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const res = await fetch(`${API_URL}${endpoint}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers as Record<string, string>),
    },
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new Error(
      `${res.status} ${endpoint}: ${json?.error?.message || text || res.statusText}`
    );
  }
  return (json.data ?? json) as T;
}

async function main() {
  const creds = await loadDemoInstructorCredentials();
  const login = await apiRequest<{ accessToken: string }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(creds),
  });
  const token = login.accessToken;

  const myCourses = await apiRequest<
    Array<{ id: string; title: string; status: string }>
  >("/api/v1/my/courses?limit=50", { token });

  // 1. Ensure a published course matching "Python" exists for E2E catalog search
  let pythonCourse = myCourses.find((c) =>
    c.title.toLowerCase().includes("python")
  );
  if (!pythonCourse) {
    pythonCourse = await apiRequest<{ id: string; title: string; status: string }>(
      "/api/v1/courses",
      {
        method: "POST",
        token,
        body: JSON.stringify({
          title: "Python Programming Fundamentals",
          description: "Learn Python basics, control flow, and problem solving.",
        }),
      }
    );
  }
  if (pythonCourse.status !== "published") {
    await apiRequest(`/api/v1/courses/${pythonCourse.id}`, {
      method: "PATCH",
      token,
      body: JSON.stringify({ status: "published" }),
    });
  }
  console.log(`Python course ready (published): ${pythonCourse.id} (${pythonCourse.title})`);

  // 2. Find target course ("Introduction to Programming" or E2E_COURSE_ID)
  const targetCourseId =
    process.env.E2E_COURSE_ID ||
    myCourses.find((c) => c.title === "Introduction to Programming")?.id ||
    pythonCourse.id;

  const detail = await apiRequest<{
    id: string;
    title: string;
    chapters: Array<{
      id: string;
      lessons: Array<{ id: string; title: string }>;
    }>;
  }>(`/api/v1/courses/${targetCourseId}`, { token });

  let targetLesson = detail.chapters.flatMap((ch) => ch.lessons)[0];
  if (!targetLesson) {
    const ch = await apiRequest<{ id: string }>(
      `/api/v1/courses/${targetCourseId}/chapters`,
      {
        method: "POST",
        token,
        body: JSON.stringify({ title: "Getting Started", orderIndex: 1 }),
      }
    );
    targetLesson = await apiRequest<{ id: string; title: string }>(
      `/api/v1/chapters/${ch.id}/lessons`,
      {
        method: "POST",
        token,
        body: JSON.stringify({ title: "First Python Lesson", orderIndex: 1 }),
      }
    );
  }

  // Ensure Python course also has at least 1 chapter + lesson so Learner Core Flow can open it
  const pyDetail = await apiRequest<{
    chapters: Array<{ lessons: Array<{ id: string }> }>;
  }>(`/api/v1/courses/${pythonCourse.id}`, { token });
  if (pyDetail.chapters.flatMap((c) => c.lessons).length === 0) {
    const ch = await apiRequest<{ id: string }>(
      `/api/v1/courses/${pythonCourse.id}/chapters`,
      {
        method: "POST",
        token,
        body: JSON.stringify({ title: "Python Basics", orderIndex: 1 }),
      }
    );
    await apiRequest(`/api/v1/chapters/${ch.id}/lessons`, {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Hello Python", orderIndex: 1 }),
    });
  }

  // 3. Seed MCQ Quiz question if missing
  let hasQuiz = false;
  try {
    const quiz = await apiRequest<{ questions?: unknown[] }>(
      `/api/v1/lessons/${targetLesson.id}/quiz`,
      { token }
    );
    hasQuiz = Array.isArray(quiz?.questions) && quiz.questions.length > 0;
  } catch {
    hasQuiz = false;
  }

  if (!hasQuiz) {
    try {
      await apiRequest(`/api/v1/lessons/${targetLesson.id}/quiz/questions`, {
        method: "POST",
        token,
        body: JSON.stringify({
          question: "What does a computer program transform input into?",
          options: ["Output", "Hardware", "Electricity", "Network"],
          correctOptionIndex: 0,
          explanation: "A program transforms input into output.",
          points: 10,
          orderIndex: 1,
        }),
      });
      console.log(`Seeded MCQ question for lesson ${targetLesson.id}`);
    } catch (err) {
      console.warn(`Could not seed MCQ question: ${(err as Error).message}`);
    }
  } else {
    console.log(`MCQ quiz already present for lesson ${targetLesson.id}`);
  }

  // 4. Seed Coding Assignment + Test Case if missing
  let hasAssignment = false;
  try {
    const existing = await apiRequest<{ id: string } | null>(
      `/api/v1/lessons/${targetLesson.id}/coding-assignment`,
      { token }
    );
    hasAssignment = Boolean(existing?.id);
  } catch {
    hasAssignment = false;
  }

  if (!hasAssignment) {
    try {
      await apiRequest(
        `/api/v1/lessons/${targetLesson.id}/coding-assignments`,
        {
          method: "POST",
          token,
          body: JSON.stringify({
            title: "Sum Two Numbers",
            description: "Read two integers from stdin and print their sum.",
            supportedLanguages: ["python"],
            starterCode: {
              python: "a, b = map(int, input().split())\nprint(a + b)\n",
            },
            timeLimitMs: 2000,
            memoryLimitMb: 128,
            passingScore: 100,
            testCases: [
              {
                input: "2 3",
                expectedOutput: "5",
                isHidden: false,
                points: 100,
                orderIndex: 1,
              },
            ],
          }),
        }
      );
      console.log(`Seeded Coding Assignment for lesson ${targetLesson.id}`);
    } catch (err) {
      console.warn(`Could not seed Coding Assignment: ${(err as Error).message}`);
    }
  } else {
    console.log(`Coding Assignment already present for lesson ${targetLesson.id}`);
  }

  console.log(`\nTarget E2E_COURSE_ID=${targetCourseId}`);
  console.log(`Target E2E_LESSON_ID=${targetLesson.id}`);
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});

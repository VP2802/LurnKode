import { expect, type Page } from "@playwright/test";

export const E2E_CONFIG = {
  learnerEmail: process.env.E2E_LEARNER_EMAIL || "",
  learnerPassword: process.env.E2E_LEARNER_PASSWORD || "",
  instructorEmail: process.env.E2E_INSTRUCTOR_EMAIL || "",
  instructorPassword: process.env.E2E_INSTRUCTOR_PASSWORD || "",
  courseId: process.env.E2E_COURSE_ID || "",
  lessonId: process.env.E2E_LESSON_ID || "",
};

export async function loginViaUi(
  page: Page,
  email: string,
  password: string
): Promise<void> {
  await page.goto("/auth/login");
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/);
}

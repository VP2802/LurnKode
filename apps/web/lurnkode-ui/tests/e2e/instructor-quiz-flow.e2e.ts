import { expect, test } from "@playwright/test";
import { E2E_CONFIG, loginViaUi } from "./helpers";

test.describe("E2E Smoke: Instructor Quiz Creation UI Flow", () => {
  test("open course quiz manager -> add MCQ question via UI", async ({
    page,
  }) => {
    test.skip(
      !E2E_CONFIG.instructorEmail ||
        !E2E_CONFIG.instructorPassword ||
        !E2E_CONFIG.courseId,
      "Set E2E_INSTRUCTOR_EMAIL, E2E_INSTRUCTOR_PASSWORD, and E2E_COURSE_ID."
    );

    const questionText = `E2E Question ${Date.now()}: What is 2 + 2?`;

    await loginViaUi(
      page,
      E2E_CONFIG.instructorEmail,
      E2E_CONFIG.instructorPassword
    );
    await page.goto(`/studio/courses/${E2E_CONFIG.courseId}/quizzes`);

    const mcqBtn = page.getByRole("button", { name: /^MCQ/i }).first();
    await expect(mcqBtn).toBeVisible({ timeout: 15_000 });
    await mcqBtn.click();

    const questionInput = page
      .getByPlaceholder(/enter.*question|question prompt/i)
      .first();
    await expect(questionInput).toBeVisible({ timeout: 10_000 });
    await questionInput.fill(questionText);

    const addBtn = page.getByRole("button", { name: /add question/i });
    await addBtn.click();

    await expect(page.getByText(questionText)).toBeVisible({ timeout: 15_000 });
  });
});

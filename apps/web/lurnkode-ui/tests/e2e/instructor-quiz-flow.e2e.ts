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

    const quizTitle = `E2E Quiz ${Date.now()}`;
    const questionText = `E2E Question ${Date.now()}: What is 2 + 2?`;

    await loginViaUi(
      page,
      E2E_CONFIG.instructorEmail,
      E2E_CONFIG.instructorPassword
    );
    await page.goto(`/studio/courses/${E2E_CONFIG.courseId}/quizzes`);

    const createBtn = page
      .getByRole("button", { name: /create (new )?assessment/i })
      .first();
    await expect(createBtn).toBeVisible({ timeout: 15_000 });
    await createBtn.click();

    const titleInput = page.getByPlaceholder(/Quiz 1\.2/i);
    await expect(titleInput).toBeVisible({ timeout: 10_000 });
    await titleInput.fill(quizTitle);

    await page.getByRole("button", { name: /continue: questions/i }).click();

    const questionInput = page
      .getByPlaceholder(/enter the question prompt here/i)
      .first();
    await expect(questionInput).toBeVisible({ timeout: 10_000 });
    await questionInput.fill(questionText);

    const saveBtn = page.getByRole("button", {
      name: /save & publish assessment/i,
    });
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    await expect(page.getByText(quizTitle).first()).toBeVisible({
      timeout: 15_000,
    });
  });
});

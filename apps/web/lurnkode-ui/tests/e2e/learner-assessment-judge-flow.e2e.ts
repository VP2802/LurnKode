import { expect, test } from "@playwright/test";
import { E2E_CONFIG, loginViaUi } from "./helpers";

test.describe("E2E Smoke: Learner Assessment & Judge Flow", () => {
  test("complete MCQ quiz and submit coding assignment for Docker Sandbox verdict", async ({
    page,
  }) => {
    test.skip(
      !E2E_CONFIG.learnerEmail ||
        !E2E_CONFIG.learnerPassword ||
        !E2E_CONFIG.courseId ||
        !E2E_CONFIG.lessonId,
      "Set E2E_LEARNER_EMAIL, E2E_LEARNER_PASSWORD, E2E_COURSE_ID, and E2E_LESSON_ID."
    );

    await loginViaUi(page, E2E_CONFIG.learnerEmail, E2E_CONFIG.learnerPassword);
    await page.goto(`/learn/${E2E_CONFIG.courseId}/${E2E_CONFIG.lessonId}`);

    const startQuizBtn = page.getByRole("button", { name: /start quiz/i });
    if (await startQuizBtn.isVisible()) {
      await startQuizBtn.click();
      const firstOption = page.locator("button").filter({ hasText: /^A\./ }).first();
      if (await firstOption.isVisible()) {
        await firstOption.click();
      }
      await page.getByRole("button", { name: /submit quiz/i }).click();
      await expect(page.getByText(/score|passed|review/i).first()).toBeVisible({
        timeout: 15_000,
      });
    }

    await page.getByRole("button", { name: /^Assignment$/i }).click();

    const answerSnippet = `def solve(): return ${Date.now()}`;
    const textAnswerInput = page.getByPlaceholder(
      /type your solution or text answer here/i
    );
    await expect(textAnswerInput).toBeVisible({ timeout: 10_000 });
    await textAnswerInput.fill(answerSnippet);

    const submitAttemptBtn = page.getByRole("button", {
      name: /submit attempt/i,
    });
    await expect(submitAttemptBtn).toBeEnabled();
    await submitAttemptBtn.click();

    await expect(page.getByText(answerSnippet).first()).toBeVisible({
      timeout: 15_000,
    });
  });
});

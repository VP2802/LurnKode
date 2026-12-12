import { expect, test } from "@playwright/test";
import { E2E_CONFIG, loginViaUi } from "./helpers";

test.describe("E2E Smoke: Learner AI Tutor Flow", () => {
  test("asks grounded question -> receives citations + feedback, and rejects out-of-scope question", async ({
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

    await page.getByRole("button", { name: /AI Tutor/i }).last().click();

    const tutorInput = page.getByPlaceholder(/ask a question about this lesson/i);
    await expect(tutorInput).toBeEnabled({ timeout: 15_000 });

    await tutorInput.fill(
      process.env.E2E_RAG_IN_SCOPE_PROMPT ||
        "Summarize the key concepts of this lesson."
    );
    await page.getByRole("button", { name: /send question to ai tutor/i }).click();

    await expect(page.getByText(/Sources \(\d+\)/i).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole("button", { name: /mark answer helpful/i }).first().click();

    await tutorInput.fill(
      "What is the current weather forecast in Tokyo tomorrow?"
    );
    await page.getByRole("button", { name: /send question to ai tutor/i }).click();

    await expect(page.getByText(/Outside course scope/i).first()).toBeVisible({
      timeout: 30_000,
    });
  });
});

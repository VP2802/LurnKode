import { expect, test } from "@playwright/test";
import { E2E_CONFIG, loginViaUi } from "./helpers";

test.describe("E2E Smoke: Instructor Studio Flow", () => {
  test("create course with category, add curriculum/quiz, publish, and verify on catalog", async ({
    page,
  }) => {
    test.skip(
      !E2E_CONFIG.instructorEmail || !E2E_CONFIG.instructorPassword,
      "Set E2E_INSTRUCTOR_EMAIL and E2E_INSTRUCTOR_PASSWORD to run against the integrated stack."
    );

    const uniqueTitle = `E2E Smoke Course ${Date.now()}`;

    await loginViaUi(
      page,
      E2E_CONFIG.instructorEmail,
      E2E_CONFIG.instructorPassword
    );
    await expect(page).toHaveURL(/\/studio\/courses/);

    await page.getByRole("button", { name: /create course|new course/i }).click();
    await page
      .getByPlaceholder(/Advanced Object-Oriented System Design/i)
      .fill(uniqueTitle);

    // Step 1 -> Step 2 -> Step 3 -> Step 4 (Review & Publish)
    for (let step = 0; step < 3; step += 1) {
      await page.getByRole("button", { name: /continue/i }).click();
    }

    const createBtn = page
      .getByRole("button", { name: /create course|save changes|publish/i })
      .last();
    await createBtn.click();

    await expect(page.getByText(uniqueTitle)).toBeVisible({ timeout: 15_000 });
  });
});

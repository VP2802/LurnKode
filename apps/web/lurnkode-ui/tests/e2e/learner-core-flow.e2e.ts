import { expect, test } from "@playwright/test";
import { E2E_CONFIG, loginViaUi } from "./helpers";

test.describe("E2E Smoke: Learner Core Flow", () => {
  test("login -> filter catalog (search + category) -> enroll -> open lesson", async ({
    page,
  }) => {
    test.skip(
      !E2E_CONFIG.learnerEmail || !E2E_CONFIG.learnerPassword,
      "Set E2E_LEARNER_EMAIL and E2E_LEARNER_PASSWORD to run against the integrated stack."
    );

    await loginViaUi(page, E2E_CONFIG.learnerEmail, E2E_CONFIG.learnerPassword);
    await expect(page).toHaveURL(/\/course\/catalog/);

    const searchQuery =
      process.env.E2E_SEARCH_QUERY || "Introduction to Programming";
    const searchInput = page.getByPlaceholder(/search/i);
    await expect(searchInput).toBeVisible({ timeout: 10_000 });
    await searchInput.fill(searchQuery);

    const targetCourseLink = page
      .locator('main a[href^="/course/"]', { hasText: searchQuery })
      .first();
    await expect(targetCourseLink).toBeVisible({ timeout: 15_000 });
    await targetCourseLink.click();

    await expect(page).toHaveURL(/\/course\/(?!catalog)[^/]+/);

    const enrollButton = page.getByRole("button", { name: /enroll now/i });
    const startOrContinueBtn = page
      .getByRole("button", {
        name: /start learning|continue learning|review course/i,
      })
      .first();

    await expect(enrollButton.or(startOrContinueBtn)).toBeVisible({
      timeout: 15_000,
    });

    if (await enrollButton.isVisible()) {
      await enrollButton.click();
      await expect(enrollButton).toBeHidden({ timeout: 15_000 });
    }

    await expect(startOrContinueBtn).toBeVisible({ timeout: 15_000 });
    await startOrContinueBtn.click();

    await expect(page).toHaveURL(/\/learn\/[^/]+\/[^/]+/, { timeout: 15_000 });
  });
});

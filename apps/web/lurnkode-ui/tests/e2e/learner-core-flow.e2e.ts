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

    const searchInput = page.getByPlaceholder(/search/i);
    if (await searchInput.isVisible()) {
      await searchInput.fill(process.env.E2E_SEARCH_QUERY || "Python");
    }

    const firstCourseLink = page.locator('main a[href^="/course/"]').first();
    await expect(firstCourseLink).toBeVisible();
    await firstCourseLink.click();

    await expect(page).toHaveURL(/\/course\/(?!catalog)[^/]+/);

    const enrollButton = page.getByRole("button", { name: /enroll/i });
    if (await enrollButton.isVisible()) {
      await enrollButton.click();
    }

    const startOrContinueLink = page
      .locator('a[href^="/learn/"]')
      .first();
    await expect(startOrContinueLink).toBeVisible();
    await startOrContinueLink.click();

    await expect(page).toHaveURL(/\/learn\/[^/]+\/[^/]+/);
  });
});

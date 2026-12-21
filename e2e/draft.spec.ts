import { expect, test } from "@playwright/test";

// `page` is one browser tab. Playwright creates a fresh one for each test and passes it in.
test("a full draft ends with a grade for every team", async ({ page }) => {
  await page.goto("/new");
  await page.getByRole("button", { name: "NO", exact: true }).click();
  await page.getByRole("button", { name: "Start mock" }).click();
  await expect(page).toHaveURL(/\/mock\//);

  // A "locator" describes how to find an element. It is looked up again each time it is used.
  const onClock = page.getByRole("heading", { name: /You are on the clock/ });
  const complete = page.getByText("Draft complete.");
  await expect(onClock.or(complete)).toBeVisible();

  // Take the best available player on each of your turns.
  while (await onClock.isVisible()) {
    const turn = await onClock.innerText();
    await page.getByRole("button", { name: "Pick", exact: true }).first().click();
    // Waits for the server's answer: this turn's heading goes away once the pick is saved.
    await expect(page.getByRole("heading", { name: turn })).toBeHidden();
  }
  await expect(complete).toBeVisible();

  const grades = page.locator("section").filter({ has: page.getByRole("heading", { name: "Draft grades" }) });
  // The header row plus 32 teams. A team with no picks gets no row, but every team has one in this data.
  await expect(grades.getByRole("row")).toHaveCount(33);

  // After a reload everything comes from the database, so this shows the draft was saved.
  await page.reload();
  await expect(complete).toBeVisible();
  await expect(grades.getByRole("row")).toHaveCount(33);
});

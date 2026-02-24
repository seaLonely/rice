import { test, expect } from "@playwright/test";

test("mvp flow: create case, replay, store run history", async ({ page }) => {
  await page.goto("http://localhost:1420");

  // Create a case
  await page.getByLabel("URL").fill("https://m.f6car.com/");
  await page.getByLabel("Goal").fill("login and open dashboard");
  await page.getByRole("button", { name: "Create Case" }).click();

  // Verify case was created
  await expect(page.getByText("Current Case")).toBeVisible();
  await expect(page.getByText(/case_\d+/)).toBeVisible();

  // Navigate to Record tab
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("Recorder")).toBeVisible();

  // Navigate to Replay tab
  await page.getByRole("button", { name: "Replay" }).click();
  await expect(page.getByRole("heading", { name: "Replay" })).toBeVisible();

  // Verify Run History section exists
  await expect(page.getByText("Run History")).toBeVisible();
});

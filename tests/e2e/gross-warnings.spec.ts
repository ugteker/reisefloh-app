import { expect, test } from "@playwright/test";
import { seedCalendarApp } from "./helpers/calendar";

test("warns when a newly entered UB duration differs substantially from the standard", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.getByRole("button", { name: "Besuch", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "08:00" }).click();
  await dialog.getByRole("group", { name: "Ende wählen" }).getByRole("button", { name: /Ende 12:00, 4 Std\./ }).click();
  await expect(dialog.getByRole("alert")).toContainText("weicht deutlich von Ihrer Standarddauer");
  await expect(dialog.getByRole("alert")).toContainText("nur die reine Unterrichtsbesuchszeit");
  await expect(dialog.getByRole("alert")).toContainText("Brutto berechnen");
  await expect(dialog.getByRole("button", { name: "Besuch speichern" })).toBeEnabled();
});

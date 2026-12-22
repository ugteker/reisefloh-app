import { expect, test } from "@playwright/test";
import { seedCalendarApp } from "./helpers/calendar";

test("groups visits in persistent invoices, completes them as a unit and links back from the LAA table", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = database.transaction(["visits"], "readwrite");
    const store = tx.objectStore("visits");
    store.clear();
    const home = { street: "Heim 1", postcode: "44227", city: "Dortmund" };
    const school = { street: "Schulweg 2", postcode: "44227", city: "Dortmund" };
    for (let i = 0; i < 3; i++) {
      const date = new Date();
      date.setDate(date.getDate() - 10 + i);
      store.put({
        id: `visit-${i}`, cycleId: "cycle", studentId: "alex", date: date.toLocaleDateString("sv-SE"),
        purpose: "Unterrichtsbesuch", departure: home, departureStartLocationId: "home", destination: school,
        startTime: "08:00", endTime: "10:00", distanceKm: 40, distanceSource: "manual", passengers: 0, vehicle: "car",
      });
    }
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    database.close();
  });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Ihre erste Abrechnung" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Abrechnung erstellen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  const candidates = page.getByRole("list", { name: "Besuche hinzufügen" });
  await expect(candidates.getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" })).toHaveCount(0);
  await candidates.locator('[data-invoice-visit="visit-0"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(1);
  await candidates.locator('[data-invoice-visit="visit-1"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await page.locator('[data-invoice-visit="visit-1"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(1);
  await candidates.locator('[data-invoice-visit="visit-1"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Vorschau", exact: true }).click();
  await expect(page.getByRole("region", { name: "Druckvorschau" })).toBeVisible();
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  await page.getByRole("button", { name: "Excel", exact: true }).click();
  const bank = page.getByRole("dialog");
  const download = page.waitForEvent("download");
  await bank.getByRole("button", { name: "Ohne Bankverbindung fortfahren" }).click();
  await expect((await download).suggestedFilename()).toContain("Abrechnung_01");
  // Export does not complete the draft.
  await expect(page.getByRole("button", { name: "Als abgerechnet markieren", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Als abgerechnet markieren", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Als abgerechnet markieren", exact: true }).click();
  await expect(page.getByRole("button", { name: "Wieder öffnen", exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("checkbox")).toHaveCount(0);

  const invoiceUrl = page.url();
  await page.goto("/zyklus?besuch=visit-0");
  await page.getByRole("link", { name: "Abgerechnet · 01", exact: true }).first().click();
  await expect(page).toHaveURL(invoiceUrl);
  await page.getByRole("button", { name: "Wieder öffnen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Wieder öffnen", exact: true }).click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("checkbox")).toHaveCount(2);
  await page.getByRole("button", { name: "Neue Abrechnung", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 02", exact: true })).toBeVisible();
  // Visits already owned by the first draft are absent from this invoice's inline list.
  await expect(candidates.getByRole("listitem")).toHaveCount(1);
  await expect(candidates.locator('[data-invoice-visit="visit-0"]')).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Meine Abrechnungen" })).toBeVisible();
  await page.getByRole("link", { name: /Abrechnung 01/ }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Meine Abrechnungen" })).not.toBeVisible();
  await page.getByRole("button", { name: "Alle Abrechnungen" }).click();
  await expect(page.getByRole("heading", { name: "Meine Abrechnungen" })).toBeVisible();
  await page.getByRole("button", { name: "Neue Abrechnung", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 03", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("starts with a mobile hero, keeps an empty draft and restores the hero when the last draft is deleted", async ({ page }) => {
  await seedCalendarApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Ihre erste Abrechnung" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Abrechnung erstellen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Als abgerechnet markieren", exact: true })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Entwurf löschen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Entwurf löschen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ihre erste Abrechnung" })).toBeVisible();
});

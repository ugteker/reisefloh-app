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
    const future = new Date();
    future.setFullYear(future.getFullYear() + 1);
    for (const [id, distanceKm, excluded] of [["planned", 20, false], ["missing", undefined, false], ["excluded", 40, true]] as const) {
      store.put({
        id, cycleId: "cycle", studentId: "alex", date: future.toLocaleDateString("sv-SE"),
        purpose: "Unterrichtsbesuch", departure: home, destination: school,
        startTime: "08:00", endTime: "10:00", distanceKm, excluded, passengers: 0, vehicle: "car",
      });
    }
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    database.close();
  });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Reisekosten abrechnen" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" })).toHaveCount(0);
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Erste Abrechnung anlegen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  const candidates = page.getByRole("list", { name: "Besuche hinzufügen" });
  await expect(candidates.getByRole("listitem")).toHaveCount(3);
  await expect(candidates.locator('[data-invoice-visit="visit-0"]').getByText("Brutto fehlt", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" })).toHaveCount(0);
  const sidebarAmounts = page.getByRole("complementary", { name: "Abrechnungen" }).getByRole("region", { name: "Beträge dieses Durchgangs" });
  await expect(sidebarAmounts).toContainText("In Abrechnung0,00 €");
  await expect(sidebarAmounts.getByText("Abgerechnet", { exact: true })).toHaveCount(0);
  await expect(sidebarAmounts.getByText("Abgegeben", { exact: true })).toHaveCount(0);
  await expect(sidebarAmounts).toContainText("Noch offen · geschätzt≈ 49,00 €");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page).toHaveURL(/\/abrechnung\?invoice=/);
  await page.getByRole("button", { name: /Abrechnung auswählen/ }).click();
  const drawer = page.getByRole("dialog", { name: "Meine Abrechnungen" });
  const amounts = drawer.getByRole("region", { name: "Beträge dieses Durchgangs" });
  await expect(amounts).toContainText("In Abrechnung0,00 €");
  await expect(amounts.getByText("Abgerechnet", { exact: true })).toHaveCount(0);
  await expect(amounts.getByText("Abgegeben", { exact: true })).toHaveCount(0);
  await expect(amounts).toContainText("Noch offen · geschätzt≈ 49,00 €");
  await expect(amounts).toContainText("Fehlende Kilometer sind nicht enthalten.");
  await page.keyboard.press("Escape");
  const draftUrl = page.url();
  await page.getByRole("button", { name: "Alle hinzufügen (3)", exact: true }).click();
  const selectedVisits = page.getByRole("list", { name: "Besuche dieser Abrechnung" });
  await expect(selectedVisits.getByRole("listitem")).toHaveCount(3);
  await expect(page.getByRole("button", { name: /Alle hinzufügen/ })).toHaveCount(0);
  await expect(selectedVisits.locator('[data-invoice-visit="planned"], [data-invoice-visit="excluded"]')).toHaveCount(0);
  await page.reload();
  await expect(selectedVisits.getByRole("listitem")).toHaveCount(3);
  await page.getByRole("button", { name: "Alle abwählen", exact: true }).click();
  await expect(candidates.getByRole("listitem")).toHaveCount(3);
  await candidates.locator('[data-invoice-visit="visit-0"]').getByText("Alex Beispiel", { exact: true }).click();
  await expect(page).toHaveURL(draftUrl);
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.locator('[data-invoice-visit="visit-0"]').getByText("In Abrechnung", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Abrechnung auswählen/ }).click();
  await expect(amounts).toContainText("In Abrechnung14,00 €");
  await page.keyboard.press("Escape");
  await candidates.locator('[data-invoice-visit="visit-1"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: /Abrechnung auswählen/ }).click();
  await expect(amounts).toContainText("In Abrechnung28,00 €");
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-invoice-visit="visit-0"]').getByText("Brutto fehlt", { exact: true })).toBeVisible();
  await page.locator('[data-invoice-visit="visit-1"]').getByText("Alex Beispiel", { exact: true }).click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(1);
  await candidates.locator('[data-invoice-visit="visit-1"] input').click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const selectedVisit = page.locator('[data-invoice-visit="visit-0"]');
  await selectedVisit.getByRole("button", { name: /Aktionen für Besuch/ }).click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Im Durchgang anzeigen", exact: true }).click();
  await expect(page).toHaveURL(/\/zyklus\?besuch=visit-0$/);
  await expect(page.locator('[data-visit="visit-0"]:visible')).toBeVisible();
  await page.getByRole("link", { name: "Abrechnung 01 · In Abrechnung", exact: true }).first().click();
  await expect(page).toHaveURL(draftUrl);
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.reload();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Excel herunterladen", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Abgeben", exact: true }).click();
  await expect(page.getByRole("region", { name: "Druckvorschau" })).toBeVisible();
  await expect(page.getByRole("alert").getByText("Brutto-Zeiten für 2 Unterrichtsbesuche fehlen", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Brutto berechnen", exact: true })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Drucken / PDF", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Zur Abrechnung", exact: true }).click();
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Abgeben", exact: true }).click();
  await page.getByRole("button", { name: "Excel herunterladen", exact: true }).click();
  const bank = page.getByRole("dialog");
  const download = page.waitForEvent("download");
  await bank.getByRole("button", { name: "Ohne Bankverbindung fortfahren" }).click();
  await expect((await download).suggestedFilename()).toContain("Abrechnung_01");
  // Export does not complete the draft.
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Zur Abrechnung", exact: true }).click();
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await page.getByRole("button", { name: "Als abgegeben markieren", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("heading")).toHaveText("Abrechnung 01 als abgegeben markieren?");
  await page.getByRole("dialog").getByRole("button", { name: "Als abgegeben markieren", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" }).locator("[data-invoice-card]").getByText("Abgegeben", { exact: true })).toBeVisible();
  await expect(page.locator('[data-invoice-visit="visit-0"]').getByText("Abgegeben", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("checkbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Drucken", exact: true }).click();
  await expect(page.getByRole("region", { name: "Druckvorschau" }).getByText(/^Abgegeben am/)).toBeVisible();
  await expect(page.getByRole("alert").getByText(/bereits abgegeben/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Brutto berechnen", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).not.toBeVisible();
  await page.getByRole("button", { name: "Zur Abrechnung", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /Abrechnung auswählen/ }).click();
  await expect(amounts).toContainText("Abgegeben28,00 €");
  await expect(amounts).toContainText("Noch offen · geschätzt≈ 21,00 €");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await page.getByRole("button", { name: "Zahlung erhalten", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Zahlung erhalten", exact: true }).click();
  await expect(sidebarAmounts).toContainText("Abgerechnet28,00 €");
  await expect(sidebarAmounts.getByText("Abgegeben", { exact: true })).toHaveCount(0);
  await expect(page.locator('[data-invoice-visit="visit-0"]').getByText("Abgerechnet", { exact: true })).toBeVisible();
  await page.locator('[data-invoice-visit="visit-0"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/zyklus\?besuch=visit-0$/);
  await page.getByRole("link", { name: "Abgerechnet · 01", exact: true }).first().click();
  await expect(sidebarAmounts).toContainText("Abgerechnet28,00 €");
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await page.getByRole("button", { name: "Zahlung zurücknehmen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Zahlung zurücknehmen", exact: true }).click();
  await expect(sidebarAmounts).toContainText("Abgegeben28,00 €");
  await expect(sidebarAmounts.getByText("Abgerechnet", { exact: true })).toHaveCount(0);

  const invoiceUrl = page.url();
  await page.locator('[data-invoice-visit="visit-0"]').getByRole("link").click();
  await expect(page).toHaveURL(/\/zyklus\?besuch=visit-0$/);
  await expect(page.locator('[data-visit="visit-0"]:visible')).toBeVisible();
  await expect(page.locator('[data-visit="visit-0"]:visible')).toHaveClass(/ring-primary/);
  await page.getByRole("link", { name: "Abgegeben · 01", exact: true }).first().click();
  await expect(page).toHaveURL(invoiceUrl);
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await page.getByRole("button", { name: "Wieder öffnen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Wieder öffnen", exact: true }).click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("checkbox")).toHaveCount(2);
  await expect(page.locator('[data-invoice-visit="visit-0"]').getByText("In Abrechnung", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Neue Abrechnung", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 02", exact: true })).toBeVisible();
  // Visits already owned by the first draft are absent from this invoice's inline list.
  await expect(candidates.getByRole("listitem")).toHaveCount(1);
  await expect(candidates.locator('[data-invoice-visit="visit-0"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Alle hinzufügen (1)", exact: true }).click();
  await expect(page.getByRole("list", { name: "Besuche dieser Abrechnung" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.locator('[data-invoice-visit="visit-2"]')).toBeVisible();
  await expect(page.locator('[data-invoice-visit="visit-0"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Aktionen für Abrechnung 02", exact: true }).click();
  await page.getByRole("button", { name: "Als abgegeben markieren", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Als abgegeben markieren", exact: true }).click();
  const sidebar = page.getByRole("complementary", { name: "Abrechnungen" });
  const cards = sidebar.locator("[data-invoice-card]");
  await expect(cards.locator("a > span:first-child")).toHaveText(["Abrechnung 01", "Abrechnung 02"]);
  await expect(cards.nth(0).getByText("Entwurf", { exact: true })).toBeVisible();
  await expect(cards.nth(1).getByText("Abgegeben", { exact: true })).toBeVisible();
  await expect(sidebar.getByRole("heading", { level: 3 })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Abrechnung 02", exact: true })).toBeVisible();
  await expect(cards.nth(1).getByRole("link")).toHaveAttribute("aria-current", "page");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  const switcher = page.getByRole("button", { name: /^Abrechnung auswählen:/ });
  await expect(switcher).toContainText("Abrechnung 01 · Entwurf");
  await switcher.click();
  await expect(drawer).toBeVisible();
  await expect.poll(async () => {
    const bounds = await drawer.boundingBox();
    return bounds ? Math.abs(bounds.y + bounds.height - 844) : Infinity;
  }).toBeLessThan(2);
  await expect(drawer.locator("[data-invoice-card] a > span:first-child")).toHaveText(["Abrechnung 01", "Abrechnung 02"]);
  await drawer.getByRole("link", { name: /Abrechnung 02/ }).click();
  await expect(drawer).not.toBeVisible();
  await expect(switcher).toContainText("Abrechnung 02 · Abgegeben");
  await switcher.click();
  await drawer.getByRole("link", { name: /Abrechnung 01/ }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).toBeEnabled();
  await page.keyboard.press("Escape");
  await switcher.click();
  await drawer.getByRole("link", { name: /Noch nicht zugeordnet/ }).click();
  await expect(page.getByRole("heading", { name: "Noch nicht zugeordnet", exact: true })).toBeVisible();
  await expect(switcher).toContainText("Noch nicht zugeordnet");
  await switcher.click();
  await drawer.getByRole("button", { name: "Neue Abrechnung", exact: true }).click();
  await expect(drawer).not.toBeVisible();
  await expect(page.getByRole("heading", { name: "Abrechnung 03", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await switcher.click();
  await expect(drawer.locator("[data-invoice-card] a > span:first-child")).toHaveText(["Abrechnung 03", "Abrechnung 01", "Abrechnung 02"]);
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
});

test("starts with a mobile hero, keeps an empty draft and restores the hero when the last draft is deleted", async ({ page }) => {
  await seedCalendarApp(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/abrechnung");
  await expect(page.getByRole("heading", { name: "Reisekosten abrechnen" })).toBeVisible();
  await expect(page.getByRole("complementary", { name: "Abrechnungen" })).toHaveCount(0);
  await page.getByRole("button", { name: "Erste Abrechnung anlegen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Abgeben", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Abrechnung 01", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Aktionen für Abrechnung 01", exact: true }).click();
  await expect(page.getByRole("button", { name: "Als abgegeben markieren", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Entwurf löschen", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Entwurf löschen", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reisekosten abrechnen" })).toBeVisible();
});

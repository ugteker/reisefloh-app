import { expect, test, type Locator } from "@playwright/test";

async function fitsInside(element: Locator, container: Locator) {
  const child = await element.boundingBox();
  const parent = await container.boundingBox();
  expect(child).not.toBeNull();
  expect(parent).not.toBeNull();
  expect(child!.x).toBeGreaterThanOrEqual(parent!.x - 1);
  expect(child!.x + child!.width).toBeLessThanOrEqual(parent!.x + parent!.width + 1);
}

test("setup and cycle controls fit a narrow phone", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Reisefloh rechnet ab/ })).toBeVisible();
  await page.getByRole("button", { name: "Mehr erfahren" }).click();
  const privacy = page.getByRole("dialog");
  await expect(privacy).toBeVisible();
  await fitsInside(privacy, page.locator("body"));
  await privacy.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Los geht’s" }).first().click();

  await page.getByLabel("Vor- und Nachname").fill("Test Name");
  for (const name of ["Ihre Privatadresse", "Adresse Ihrer Dienststelle"]) {
    const address = page.getByRole("group", { name });
    await address.getByLabel("Straße und Hausnummer").fill("Test 1");
    await address.getByLabel("PLZ").fill("44227");
    await address.getByLabel("Ort").fill("Dortmund");
  }
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByLabel("IBAN").fill("DE89370400440532013000");
  await page.getByLabel("Name der Bank").fill("Testbank");
  await page.getByLabel("BIC").fill("TESTDEFF");
  await page.getByRole("button", { name: "Weiter" }).click();
  await page.getByRole("button", { name: "Weiter", exact: true }).click();
  await page.getByRole("radio", { name: "Abweichender Zeitraum" }).click();

  const card = page.locator('[data-slot="card"]');
  for (const control of [page.getByLabel("Beginn", { exact: true }), page.getByLabel("Ende", { exact: true }), page.getByRole("button", { name: "Durchgang anlegen und loslegen" })]) {
    await fitsInside(control, card);
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Durchgang anlegen und loslegen" }).click();
  await expect(page).toHaveURL(/\/zyklus/, { timeout: 20_000 });
  const nav = page.getByRole("navigation", { name: "Hauptmenü" });
  for (const link of await nav.getByRole("link").all()) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await fitsInside(link, nav);
  }
  await page.getByRole("button", { name: "Durchgang bearbeiten" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await fitsInside(dialog, page.locator("body"));
  await dialog.getByLabel("Einstellungstermin").click();
  await page.getByRole("option", { name: "Abweichendes Datum" }).click();
  await fitsInside(dialog.getByLabel("Beginn", { exact: true }), dialog);
  await fitsInside(dialog.getByLabel("Ende", { exact: true }), dialog);
  await dialog.getByRole("button", { name: "Close" }).click();

  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(["cycles", "visits"], "readwrite");
    const cycles = transaction.objectStore("cycles");
    const request = cycles.getAll();
    request.onsuccess = () => {
      const cycle = request.result.find((item) => item.active);
      cycle.name = "Ein besonders langer Durchgangsname für die mobile Auswahl";
      cycles.put(cycle);
      // the cycle picker only renders with more than one cycle
      cycles.put({ ...cycle, id: "mobile-cycle-2", name: "Älterer Durchgang", active: false, startDate: "2020-01-01" });
      transaction.objectStore("visits").put({
        id: "mobile-visit",
        cycleId: cycle.id,
        date: "2026-11-02",
        purpose: "Unterrichtsbesuch",
        departure: { street: "Test 1", postcode: "44227", city: "Dortmund" },
        destination: { street: "Test 2", postcode: "44227", city: "Dortmund" },
        startTime: "08:00",
        endTime: "09:00",
        vehicle: "car",
        distanceKm: 10,
        passengers: 0,
      });
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  });
  await page.goto("/abrechnung");
  const select = page.getByLabel("Durchgang", { exact: true });
  await expect(select).toBeVisible();
  await fitsInside(select, page.locator("main"));
  await select.click();
  const option = page.getByRole("option", { name: /Ein besonders langer Durchgangsname/ });
  await expect(option).toBeVisible();
  expect((await option.boundingBox())!.height).toBeGreaterThan(48);
  await page.keyboard.press("Escape");
  const sheet = page.locator(".sheet-fit");
  await expect(sheet).toBeVisible();
  await expect.poll(() => sheet.evaluate((el) => Number.parseFloat(getComputedStyle(el).zoom))).toBeLessThan(1);
  await page.emulateMedia({ media: "print" });
  expect(await sheet.evaluate((el) => getComputedStyle(el).zoom)).toBe("1");
});

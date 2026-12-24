import { expect, test } from "@playwright/test";
import { seedCalendarApp } from "./helpers/calendar";

test("opens all appointments from the upcoming card and keeps the other views available", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction("visits", "readwrite");
    transaction.objectStore("visits").put({
      id: "future", cycleId: "cycle", studentId: "sam", date: "2099-01-01", endDate: "2099-01-02",
      purpose: "Unterrichtsbesuch",
      departure: { street: "", postcode: "", city: "Dortmund" },
      destination: { street: "", postcode: "", city: "Dortmund" },
      startTime: "08:00", endTime: "09:00", vehicle: "car",
      distanceSource: "manual", passengers: 0, planned: true,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  });
  await page.reload();

  await page.getByRole("region", { name: "Als Nächstes" }).getByRole("button", { name: "Alle Termine" }).click();
  await expect(page.getByRole("button", { name: "Termine", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Alle Termine (2)" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sam Muster.*Geplant/ })).toHaveAttribute("href", "/besuche/future");
  await expect(page.getByRole("link", { name: /Sam Muster.*Geplant/ }).getByText("Dauer: 25:00 h")).toBeVisible();
  await page.getByRole("button", { name: "Personen", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Lehramtsanwärter\(innen\)/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Karte", exact: true })).toBeVisible();
});

test("the appointments view remains available when the cycle is empty", async ({ page }) => {
  await seedCalendarApp(page);
  await page.getByRole("button", { name: "Termine", exact: true }).click();
  await expect(page.getByText("Noch keine Termine in diesem Durchgang.")).toBeVisible();
  await page.getByRole("button", { name: "Zu Personen" }).click();
  await expect(page.getByRole("heading", { name: /Lehramtsanwärter\(innen\)/ })).toBeVisible();
});

test("planned visits remain readable on narrow mobile screens", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-09T08:00:00") });
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = database.transaction(["students", "visits"], "readwrite");
    transaction.objectStore("students").put({ id: "mobile", cycleId: "cycle", name: "Kourtetidou", schoolId: "school-alex" });
    transaction.objectStore("visits").put({
      id: "mobile", cycleId: "cycle", studentId: "mobile", date: "2026-12-09",
      purpose: "Unterrichtsbesuch",
      departure: { street: "", postcode: "", city: "Dortmund" },
      destination: { street: "", postcode: "", city: "Dortmund" },
      startTime: "10:35", endTime: "11:35", vehicle: "car",
      distanceSource: "manual", passengers: 0, planned: true,
    });
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    database.close();
  });
  await page.reload();
  await page.getByRole("button", { name: "Termine", exact: true }).click();
  const row = page.getByRole("link", { name: /Kourtetidou.*Geplant/ });
  await expect(row.getByText("Heute")).toBeVisible();

  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const name = row.getByText("Kourtetidou");
    const measurements = await name.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height, lineHeight: parseFloat(getComputedStyle(element).lineHeight) };
    });
    expect(measurements.width).toBeGreaterThan(100);
    expect(measurements.height).toBeLessThanOrEqual(measurements.lineHeight + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

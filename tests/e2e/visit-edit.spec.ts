import { expect, test } from "@playwright/test";
import { seedCalendarApp } from "./helpers/calendar";

test("edits teaching times, recalculates gross and removes it for one visit", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("visits", "readwrite");
    const store = tx.objectStore("visits");
    const request = store.get("existing");
    request.onsuccess = () => store.put({
      ...request.result, distanceKm: 50, distanceSource: "manual", startTime: "07:15", endTime: "10:45",
      gross: { netStart: "08:00", netEnd: "10:00", driveMin: 15, prepMin: 30, postMin: 30 },
    });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  });
  await page.goto("/zyklus?besuch=existing");
  const row = page.locator('[data-visit="existing"]:visible');
  await row.getByRole("button", { name: "Besuch bearbeiten" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Unterrichtszeit", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Berechnete Brutto-Zeit 07:15–10:45 Uhr")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ende 10:00, 2 Std." })).toHaveClass(/bg-primary/);
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "09:00" }).click();
  await dialog.getByRole("button", { name: /Mehr Angaben/ }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Ende 11:00, 2 Std." })).toHaveClass(/bg-primary/);
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("Besuch gespeichert. Brutto-Zeit wurde neu berechnet.")).toBeVisible();
  await page.goto("/besuche/existing");
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Berechnete Brutto-Zeit 08:15–11:45 Uhr")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ende 11:00, 2 Std." })).toHaveClass(/bg-primary/);
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "10:00", exact: true }).click();
  await dialog.getByRole("button", { name: "Besuch speichern" }).click();
  await expect(page.getByText("Besuch gespeichert. Brutto-Zeit wurde neu berechnet.")).toBeVisible();
  await page.goto("/zyklus?besuch=existing");
  await row.getByRole("button", { name: "Besuch bearbeiten" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Berechnete Brutto-Zeit 09:15–12:45 Uhr")).toBeVisible();
  await dialog.getByRole("button", { name: "Brutto-Berechnung entfernen" }).click();
  await dialog.getByRole("button", { name: "Besuch speichern" }).click();
  await expect(row.getByText("Dauer: 2:00 h")).toBeVisible();
  await expect(row.locator("summary")).toHaveCount(0);
});

test("shows the start time on mobile and expands the gross duration details", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("visits", "readwrite");
    const store = tx.objectStore("visits");
    const request = store.get("existing");
    request.onsuccess = () => store.put({
      ...request.result, startTime: "07:15", endTime: "10:45",
      gross: { netStart: "08:00", netEnd: "10:00", driveMin: 15, prepMin: 30, postMin: 30 },
    });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/zyklus?besuch=existing");
  const row = page.locator('[data-visit="existing"]:visible');
  await expect(row.getByText(/07:15/)).toBeVisible();
  const details = row.locator("details");
  const summary = details.locator("summary");
  await expect(summary).toContainText(/3:30 h\s*· Brutto/);
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await summary.locator(":scope > span").boundingBox())!.height).toBeLessThan(44);
  await expect(details.getByText(/Unterricht 08:00–10:00/)).not.toBeVisible();
  await summary.click();
  await expect(details.getByText(/Unterricht 08:00–10:00/)).toBeVisible();
  await summary.click();
  await expect(details.getByText(/Unterricht 08:00–10:00/)).not.toBeVisible();
});

test("edits a visit in the familiar calendar dialog without losing its other details", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const request = indexedDB.open("sheet-filler");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    const tx = db.transaction("visits", "readwrite");
    const store = tx.objectStore("visits");
    const get = store.get("existing");
    get.onsuccess = () => store.put({
      ...get.result,
      distanceKm: 50,
      distanceSource: "manual",
      otherCost: 12,
      calendarSourceEventKey: "event-1",
    });
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  });
  await page.goto("/zyklus?besuch=existing");
  await page.locator('[data-visit="existing"]:visible').getByRole("button", { name: "Besuch bearbeiten" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Besuch bearbeiten" })).toBeVisible();
  await expect(dialog.getByText(/Besuch bei Alex Beispiel/)).toBeVisible();
  await expect(dialog.getByRole("switch", { name: "Mehrere Tage auswählen" })).toHaveCount(0);
  await expect(dialog.getByLabel("Abfahrt ab")).toBeVisible();
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "09:00" }).click();
  await expect(dialog.getByText(/09:00 – 10:00/)).toBeVisible();
  await dialog.getByRole("button", { name: /Mehr Angaben/ }).click();
  const details = page.getByRole("dialog");
  await expect(details.getByRole("radiogroup", { name: "Anlass" })).toBeVisible();
  await expect(details.getByText(/09:00 – 10:00/)).toBeVisible();
  await page.keyboard.press("Escape");

  await page.locator('[data-visit="existing"]:visible').getByRole("button", { name: "Besuch bearbeiten" }).click();
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "09:00" }).click();
  await dialog.getByRole("button", { name: "Besuch speichern" }).click();
  await expect(dialog).toHaveCount(0);
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const value = await new Promise<Record<string, unknown>>((resolve, reject) => {
      const request = db.transaction("visits").objectStore("visits").get("existing");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return value;
  });
  expect(saved).toMatchObject({
    date: "2027-01-12", startTime: "09:00", endTime: "10:00", distanceKm: 50,
    distanceSource: "manual", otherCost: 12, calendarSourceEventKey: "event-1",
  });
  await page.goto("/besuche/existing");
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Besuch bearbeiten" })).toBeVisible();
  await expect(page.getByRole("dialog").getByText(/09:00 – 10:00/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: /Mehr Angaben/ }).click();
  await expect(page.getByRole("radiogroup", { name: "Anlass" })).toBeVisible();
});

test("asks before replacing another planned visit on the selected day", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.evaluate(async () => {
    const request = indexedDB.open("sheet-filler");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction("visits", "readwrite");
    const store = tx.objectStore("visits");
    const get = store.get("existing");
    get.onsuccess = () => {
      const date = "2099-01-12";
      store.put({ ...get.result, date });
      store.put({ ...get.result, id: "planned", date, startTime: "10:00", endTime: "11:00" });
    };
    await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    db.close();
  });
  await page.goto("/besuche/existing");
  await page.getByRole("dialog").getByRole("button", { name: "Besuch speichern" }).click();
  const confirm = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "Geplanten Besuch ersetzen?" }) });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Ersetzen", exact: true }).click();
  await expect(page).toHaveURL(/\/zyklus$/);
  const ids = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("sheet-filler");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const request = db.transaction("visits").objectStore("visits").getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return keys;
  });
  expect(ids).toEqual(["existing"]);
});

test("reveals end time and departure in sequence only when adding", async ({ page }) => {
  await seedCalendarApp(page, true);
  await page.getByRole("button", { name: "Besuch", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("group", { name: "Beginn schnell wählen" })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Ende wählen" })).toHaveCount(0);
  await expect(dialog.getByLabel("Abfahrt ab")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Besuch speichern" })).toHaveCount(0);
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "09:00" }).click();
  await expect(dialog.getByRole("group", { name: "Ende wählen" })).toBeVisible();
  await expect(dialog.getByLabel("Abfahrt ab")).toHaveCount(0);
  await dialog.getByRole("group", { name: "Ende wählen" }).getByRole("button", { name: /Ende 11:00/ }).click();
  await expect(dialog.getByLabel("Abfahrt ab")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Besuch speichern" })).toBeEnabled();
  await dialog.getByRole("group", { name: "Beginn schnell wählen" }).getByRole("button", { name: "10:00" }).click();
  await expect(dialog.getByLabel("Abfahrt ab")).toHaveCount(0);
});

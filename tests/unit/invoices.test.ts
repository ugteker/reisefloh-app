import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { db, SheetDB } from "@/lib/db/db";
import { deleteAll, exportAll, importAll } from "@/lib/backup/backup";
import { assignVisits, completeInvoice, createInvoice, deleteInvoice, invoicePaidAt, reopenInvoice, setInvoicePaid } from "@/lib/db/invoices";
import { deleteVisit, saveVisit, setExcluded } from "@/lib/db/visits";
import { deleteCycle } from "@/lib/db/cycle";
import { forecast } from "@/lib/calc/forecast";
import type { TeacherProfile, Visit } from "@/lib/db/types";

const address = { street: "Testweg 1", postcode: "44100", city: "Dortmund" };
const profile: TeacherProfile = {
  id: "profile", fullName: "Test Person", homeAddress: address, bankName: "", iban: "", bic: "",
  accountKnown: true, stillTeachingAtSchool: false, setupComplete: true,
};
const visit = (id: string, extra: Partial<Visit> = {}): Visit => ({
  id, cycleId: "c", studentId: "s", date: "2025-01-03", purpose: "Unterrichtsbesuch",
  departure: address, destination: address, startTime: "08:00", endTime: "10:00",
  vehicle: "car", distanceKm: 40, distanceSource: "manual", passengers: 0, ...extra,
});

beforeEach(async () => {
  await deleteAll();
  await db.cycles.add({ id: "c", name: "Durchgang", startDate: "2025-01-01", endDate: "2027-01-01", active: true });
  await db.profile.put(profile);
  await db.students.add({ id: "s", cycleId: "c", name: "Alex", schoolId: "school" });
});

describe("invoices", () => {
  it("persists one owning draft per visit and releases visits on deselection or draft deletion", async () => {
    await db.visits.bulkAdd([visit("a"), visit("b")]);
    const first = await createInvoice("c");
    const second = await createInvoice("c");
    await assignVisits(first.id, ["a"], true);
    await expect(createInvoice("c", ["a"])).rejects.toThrow("bereits zugeordnet");
    expect(await db.invoices.count()).toBe(2);
    await expect(assignVisits(second.id, ["b", "a"], true)).rejects.toThrow("bereits zugeordnet");
    expect((await db.visits.get("b"))?.invoiceId).toBeUndefined();
    await assignVisits(first.id, ["a"], false);
    await assignVisits(second.id, ["a"], true);
    await deleteInvoice(second.id);
    expect((await db.visits.get("a"))?.invoiceId).toBeUndefined();
    expect(await db.visits.count()).toBe(2);
  });

  it("rejects planned, excluded, legacy-settled and wrong-cycle visits", async () => {
    await db.visits.bulkAdd([
      visit("planned", { date: "2099-01-01" }), visit("excluded", { excluded: true }),
      visit("settled", { paidAt: "2025-02-01" }), visit("foreign", { cycleId: "other" }),
    ]);
    const invoice = await createInvoice("c");
    for (const id of ["planned", "excluded", "settled", "foreign"]) {
      await expect(assignVisits(invoice.id, [id], true)).rejects.toThrow();
      expect((await db.visits.get(id))?.invoiceId).toBeUndefined();
    }
    await expect(completeInvoice(invoice.id)).rejects.toThrow("zuerst Besuche");
  });

  it("completes the whole invoice, preserves export data, locks visits and reopens as one draft", async () => {
    await db.visits.bulkAdd([visit("a"), visit("b", { distanceKm: 20 })]);
    const invoice = await createInvoice("c");
    await assignVisits(invoice.id, ["a", "b"], true);
    await completeInvoice(invoice.id);
    const completed = (await db.invoices.get(invoice.id))!;
    expect(completed.snapshot?.pages[0].totals.payout).toBe(21);
    expect(completed.snapshot?.names.s).toBe("Alex");
    expect(completed.snapshot?.profile?.fullName).toBe("Test Person");
    const visits = await db.visits.toArray();
    expect(visits.every((v) => v.settledAt === completed.completedAt)).toBe(true);
    expect(forecast(visits, [], 0, {}).settled.payout).toBe(21);
    await expect(saveVisit({ ...visits[0], distanceKm: 100 })).rejects.toThrow("zuerst wieder öffnen");
    await expect(deleteVisit("a")).rejects.toThrow("zuerst wieder öffnen");
    await expect(assignVisits(invoice.id, ["a"], false)).rejects.toThrow("zuerst wieder öffnen");
    await expect(setExcluded(["a"], true)).rejects.toThrow("zugehörige Abrechnung");
    await expect(deleteInvoice(invoice.id)).rejects.toThrow("zuerst wieder öffnen");
    await db.profile.update("profile", { fullName: "Changed" });
    await db.students.update("s", { name: "Changed" });
    expect((await db.invoices.get(invoice.id))?.snapshot).toEqual(completed.snapshot);
    await reopenInvoice(invoice.id);
    expect((await db.invoices.get(invoice.id))?.snapshot).toBeUndefined();
    expect((await db.visits.toArray()).every((v) => v.invoiceId === invoice.id && !v.settledAt)).toBe(true);
    await saveVisit({ ...(await db.visits.get("a"))!, distanceKm: 50 });
  });

  it("keeps draft membership when editing and refuses completion with missing km", async () => {
    await db.visits.add(visit("a", { distanceKm: undefined }));
    const invoice = await createInvoice("c");
    await assignVisits(invoice.id, ["a"], true);
    await expect(completeInvoice(invoice.id)).rejects.toThrow("Kilometer");
    await saveVisit(visit("a", { distanceKm: 40 }));
    expect((await db.visits.get("a"))?.invoiceId).toBe(invoice.id);
    await completeInvoice(invoice.id);
  });

  it("records and reverses payment for a submitted invoice without changing its snapshot", async () => {
    await db.visits.bulkAdd([visit("a"), visit("b")]);
    const invoice = await createInvoice("c");
    await assignVisits(invoice.id, ["a", "b"], true);
    await expect(setInvoicePaid(invoice.id, true)).rejects.toThrow("Nur abgegebene");
    await completeInvoice(invoice.id);
    const submitted = (await db.invoices.get(invoice.id))!;
    await setInvoicePaid(invoice.id, true);
    expect(invoicePaidAt(submitted, await db.visits.toArray())).toBeTruthy();
    expect((await db.visits.toArray()).every((v) => !!v.paidAt && !!v.settledAt)).toBe(true);
    expect((await db.invoices.get(invoice.id))?.snapshot).toEqual(submitted.snapshot);
    const backup = await exportAll();
    await deleteAll();
    await importAll(backup);
    expect(invoicePaidAt(submitted, await db.visits.toArray())).toBeTruthy();
    await db.visits.update("a", { paidAt: undefined });
    expect(invoicePaidAt(submitted, await db.visits.toArray())).toBeUndefined();
    await setInvoicePaid(invoice.id, false);
    expect(invoicePaidAt(submitted, await db.visits.toArray())).toBeUndefined();
    expect((await db.visits.toArray()).every((v) => !v.paidAt && !!v.settledAt)).toBe(true);
    await setInvoicePaid(invoice.id, true);
    await reopenInvoice(invoice.id);
    expect((await db.visits.toArray()).every((v) => !v.paidAt && !v.settledAt && v.invoiceId === invoice.id)).toBe(true);
  });

  it("backs up invoices with their snapshots and removes them when the cycle is deleted", async () => {
    await db.visits.add(visit("a"));
    const invoice = await createInvoice("c");
    await assignVisits(invoice.id, ["a"], true);
    await completeInvoice(invoice.id);
    const frozen = await db.invoices.get(invoice.id);
    const json = await exportAll();
    await deleteAll();
    await importAll(json);
    expect(await db.invoices.get(invoice.id)).toEqual(frozen);
    expect((await db.visits.get("a"))?.invoiceId).toBe(invoice.id);
    await deleteCycle("c");
    expect(await db.invoices.count()).toBe(0);
    expect(await db.visits.count()).toBe(0);
  });

  it("imports older backups as explicitly labelled historical date groups", async () => {
    await importAll(JSON.stringify({
      app: "sheet-filler", version: 1,
      visits: [visit("a", { settledAt: "2025-02-01" }), visit("b", { paidAt: "2025-03-01" }), visit("c")],
    }));
    const invoices = await db.invoices.toArray();
    expect(invoices).toHaveLength(2);
    expect(invoices.every((i) => i.legacy && i.snapshot?.visits.length === 1)).toBe(true);
    const paid = invoices.find((i) => i.completedAt === "2025-03-01")!;
    await reopenInvoice(paid.id);
    expect((await db.visits.get("b"))?.paidAt).toBeUndefined();
    expect((await db.visits.get("c"))?.invoiceId).toBeUndefined();
  });

  it("upgrades the existing database without losing old settled visits", async () => {
    const name = `invoice-migration-${crypto.randomUUID()}`;
    const legacy = new Dexie(name);
    legacy.version(1).stores({
      profile: "id", startLocations: "id", cycles: "id, active", schools: "id, cycleId",
      students: "id, cycleId, schoolId", visits: "id, cycleId, studentId, date", routeCache: "key",
    });
    legacy.version(2).stores({ calendarAliases: "key, studentId" });
    await legacy.open();
    await legacy.table("visits").add(visit("old", { settledAt: "2025-02-01" }));
    legacy.close();
    const upgraded = new SheetDB(name);
    try {
      await upgraded.open();
      const [invoice] = await upgraded.invoices.toArray();
      expect(invoice.legacy).toBe(true);
      expect(invoice.snapshot?.pages[0].totals.payout).toBe(14);
      expect((await upgraded.visits.get("old"))?.invoiceId).toBe(invoice.id);
    } finally { await upgraded.delete(); }
  });
});

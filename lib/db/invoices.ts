import { format } from "date-fns";
import { isClaimed } from "@/lib/calc/calc";
import { paginate } from "@/lib/calc/paginate";
import { db } from "./db";
import { namedVisits } from "./invoiceMigration";
import { newId } from "./repositories";
import type { Invoice, Visit } from "./types";

export const invoiceTitle = (invoice: Pick<Invoice, "number">) => `Abrechnung ${String(invoice.number).padStart(2, "0")}`;
export const availableForInvoice = (v: Visit, now = new Date()) =>
  !v.invoiceId && !v.settledAt && !v.paidAt && !v.excluded && isClaimed(v, now);

export function invoicePaidAt(invoice: Invoice, visits: Visit[]): string | undefined {
  const owned = visits.filter((visit) => visit.invoiceId === invoice.id);
  return invoice.completedAt && owned.length && owned.every((visit) => visit.paidAt)
    ? owned.map((visit) => visit.paidAt!).sort().at(-1)
    : undefined;
}

export async function setInvoicePaid(id: string, paid: boolean) {
  await db.transaction("rw", db.invoices, db.visits, async () => {
    const invoice = await db.invoices.get(id);
    if (!invoice?.completedAt) throw new Error("Nur abgegebene Abrechnungen können als bezahlt markiert werden.");
    const visits = await db.visits.where("invoiceId").equals(id).toArray();
    if (!visits.length) throw new Error("Diese Abrechnung enthält keine Besuche.");
    await db.visits.where("invoiceId").equals(id).modify({ paidAt: paid ? format(new Date(), "yyyy-MM-dd") : undefined });
  });
}

async function draft(id: string) {
  const invoice = await db.invoices.get(id);
  if (!invoice) throw new Error("Abrechnung nicht gefunden.");
  if (invoice.completedAt) throw new Error("Bitte die Abrechnung zuerst wieder öffnen.");
  return invoice;
}

export async function createInvoice(cycleId: string, visitIds: string[] = []): Promise<Invoice> {
  return db.transaction("rw", db.invoices, db.cycles, db.visits, async () => {
    if (!await db.cycles.get(cycleId)) throw new Error("Durchgang nicht gefunden.");
    const invoices = await db.invoices.where("cycleId").equals(cycleId).toArray();
    const invoice: Invoice = {
      id: newId(), cycleId, number: Math.max(0, ...invoices.map((i) => i.number)) + 1,
      createdAt: new Date().toISOString(),
    };
    await db.invoices.add(invoice);
    if (visitIds.length) await assignVisits(invoice.id, visitIds, true);
    return invoice;
  });
}

/** Visit ownership is changed transactionally, including eligibility and cross-invoice checks. */
export async function assignVisits(invoiceId: string, ids: string[], selected: boolean) {
  await db.transaction("rw", db.invoices, db.visits, async () => {
    const invoice = await draft(invoiceId);
    for (const id of new Set(ids)) {
      const visit = await db.visits.get(id);
      if (!visit || visit.cycleId !== invoice.cycleId) throw new Error("Besuch gehört nicht zu diesem Durchgang.");
      if (selected) {
        if (visit.invoiceId === invoiceId) continue;
        if (!availableForInvoice(visit)) throw new Error("Besuch ist bereits zugeordnet oder nicht abrechenbar.");
      } else if (visit.invoiceId !== invoiceId) {
        throw new Error("Besuch gehört nicht zu dieser Abrechnung.");
      }
      await db.visits.update(id, { invoiceId: selected ? invoiceId : undefined });
    }
  });
}

export async function completeInvoice(id: string) {
  await db.transaction("rw", [db.invoices, db.visits, db.profile, db.students, db.schools, db.startLocations], async () => {
    await draft(id);
    const visits = await db.visits.where("invoiceId").equals(id).toArray();
    if (!visits.length) throw new Error("Bitte zuerst Besuche hinzufügen.");
    if (visits.some((v) => !isClaimed(v) || v.excluded || v.paidAt || v.settledAt || !v.distanceKm)) {
      throw new Error("Bitte die Besuche prüfen: Termin, Kilometer oder Abrechnungsstatus sind unvollständig.");
    }
    const profile = await db.profile.get("profile");
    if (!profile) throw new Error("Bitte zuerst Ihre persönlichen Daten ergänzen.");
    const completedAt = format(new Date(), "yyyy-MM-dd");
    const places = [...await db.schools.toArray(), ...await db.startLocations.toArray()];
    const frozen = namedVisits(visits.map((v) => ({ ...v, settledAt: completedAt })), places);
    const names = Object.fromEntries((await db.students.toArray()).map((s) => [s.id, s.name]));
    await db.invoices.update(id, {
      completedAt,
      snapshot: { profile, visits: frozen, pages: paginate(frozen), names, printDate: completedAt },
    });
    await db.visits.where("invoiceId").equals(id).modify({ settledAt: completedAt });
  });
}

export async function reopenInvoice(id: string) {
  await db.transaction("rw", db.invoices, db.visits, async () => {
    const invoice = await db.invoices.get(id);
    if (!invoice?.completedAt) throw new Error("Diese Abrechnung ist nicht abgeschlossen.");
    await db.invoices.update(id, { completedAt: undefined, snapshot: undefined, legacy: undefined });
    await db.visits.where("invoiceId").equals(id).modify({ settledAt: undefined, paidAt: undefined });
  });
}

export async function deleteInvoice(id: string) {
  await db.transaction("rw", db.invoices, db.visits, async () => {
    await draft(id);
    await db.visits.where("invoiceId").equals(id).modify({ invoiceId: undefined });
    await db.invoices.delete(id);
  });
}

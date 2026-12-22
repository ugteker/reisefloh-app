import type { Transaction } from "dexie";
import { paginate } from "@/lib/calc/paginate";
import { addressKey } from "@/lib/distance/distance";
import type { Address, Invoice, School, StartLocation, Student, TeacherProfile, Visit } from "./types";

export function namedVisits(visits: Visit[], places: { name: string; address: Address }[]): Visit[] {
  const named = (address: Address): Address => {
    const place = address.street && places.find((p) => addressKey(p.address) === addressKey(address));
    return place ? { ...address, label: place.name } : address;
  };
  return visits.map((v) => ({ ...v, departure: named(v.departure), destination: named(v.destination) }));
}

/** Preserve historical flags without guessing old invoice boundaries: group explicitly by recorded completion date. */
export async function migrateLegacyInvoices(tx: Transaction): Promise<void> {
  const visits = await tx.table<Visit>("visits").toArray();
  const existing = await tx.table<Invoice>("invoices").toArray();
  const profile = await tx.table<TeacherProfile>("profile").get("profile");
  const schools = await tx.table<School>("schools").toArray();
  const locations = await tx.table<StartLocation>("startLocations").toArray();
  const names = Object.fromEntries((await tx.table<Student>("students").toArray()).map((s) => [s.id, s.name]));
  const groups = new Map<string, Visit[]>();
  for (const visit of visits) {
    const completedAt = visit.settledAt ?? visit.paidAt;
    if (visit.invoiceId || !completedAt) continue;
    const key = JSON.stringify([visit.cycleId, completedAt]);
    groups.set(key, [...(groups.get(key) ?? []), visit]);
  }
  for (const group of groups.values()) {
    const completedAt = (group[0].settledAt ?? group[0].paidAt)!;
    const cycleId = group[0].cycleId;
    const id = crypto.randomUUID();
    const number = Math.max(0, ...existing.filter((i) => i.cycleId === cycleId).map((i) => i.number)) + 1;
    const frozen = namedVisits(group.map((v) => ({ ...v, invoiceId: id })), [...schools, ...locations]);
    const invoice: Invoice = {
      id, cycleId, number, completedAt, createdAt: completedAt, legacy: true,
      snapshot: { profile, visits: frozen, pages: paginate(frozen), names, printDate: completedAt },
    };
    await tx.table<Invoice>("invoices").add(invoice);
    for (const visit of group) await tx.table<Visit>("visits").update(visit.id, { invoiceId: id });
    existing.push(invoice);
  }
}

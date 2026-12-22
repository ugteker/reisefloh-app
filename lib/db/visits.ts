import { format } from "date-fns";
import { db } from "./db";
import { newId } from "./repositories";
import { resolveRoundTrip } from "@/lib/distance/cache";
import { defaultDuration, endForNewStart, isPlanned } from "@/lib/calc/calc";
import type { OneWayFetcher } from "@/lib/distance/distance";
import type { Address, Purpose, Visit } from "./types";

export const compareVisits = (a: Visit, b: Visit) =>
  a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime);

export const sortVisits = (v: Visit[]) => [...v].sort(compareVisits);

/** Latest visit on the same day that starts before the given time (for chained trips). */
export function sameDayPrevious(visits: Visit[], date: string, startTime: string, excludeId?: string) {
  return sortVisits(visits)
    .filter((v) => v.id !== excludeId && !isPlanned(v) && v.date === date && v.startTime < startTime)
    .at(-1);
}

export const listVisits = (cycleId: string) => db.visits.where("cycleId").equals(cycleId).toArray();
async function assertEditable(visit: Visit | undefined) {
  if (visit?.invoiceId && (await db.invoices.get(visit.invoiceId))?.completedAt) {
    throw new Error("Dieser Besuch gehört zu einer abgeschlossenen Abrechnung. Bitte die Abrechnung zuerst wieder öffnen.");
  }
}

export const saveVisit = (v: Visit) => db.transaction("rw", db.visits, db.invoices, async () => {
  const current = await db.visits.get(v.id);
  await assertEditable(current);
  if (current?.invoiceId && (v.excluded || v.paidAt || !isPlanned(current) && isPlanned(v))) {
    throw new Error("Bitte den Besuch zuerst aus der Abrechnung nehmen.");
  }
  return db.visits.put({ ...v, invoiceId: current?.invoiceId });
});
export const deleteVisit = (id: string) => db.transaction("rw", db.visits, db.invoices, async () => {
  await assertEditable(await db.visits.get(id));
  await db.visits.delete(id);
});

export interface NewVisitInput {
  studentId: string;
  dates: string[];
  purpose?: Purpose;
  /** departure; defaults to the profile's default start location */
  startLocationId?: string;
  /** one-off departure address (e.g. a school); wins over startLocationId */
  departure?: Address;
  startTime?: string;
  endTime?: string;
  /** Dates (user-confirmed) whose visit starts at the previous same-day visit's destination. */
  chainDates?: string[];
}

const sameAddress = (a: Address, b: Address) => a.street === b.street && a.postcode === b.postcode && a.city === b.city;

/** Per date, the latest visit of that day starting before startTime whose destination differs from the student's school. */
export async function chainCandidates(studentId: string, dates: string[], startTime: string): Promise<Record<string, Visit>> {
  const student = await db.students.get(studentId);
  const school = student && (await db.schools.get(student.schoolId));
  if (!school) return {};
  const out: Record<string, Visit> = {};
  for (const date of dates) {
    const prev = sameDayPrevious(await db.visits.where("date").equals(date).toArray(), date, startTime);
    if (prev && !sameAddress(prev.destination, school.address)) out[date] = prev;
  }
  return out;
}

/** Creates one complete visit per date (school, default departure, default times, cached distance). Skips duplicates. */
export async function createVisits(
  input: NewVisitInput,
  fetcher?: OneWayFetcher,
): Promise<{ created: Visit[]; skipped: string[]; replaced: number }> {
  const student = await db.students.get(input.studentId);
  if (!student) throw new Error("Lehramtsanwärter(in) nicht gefunden");
  const [school, profile, existing] = await Promise.all([
    db.schools.get(student.schoolId),
    db.profile.get("profile"),
    db.visits.where("studentId").equals(student.id).toArray(),
  ]);
  if (!school) throw new Error("Schule nicht gefunden");
  const startId = input.startLocationId ?? profile?.defaultStartLocationId;
  const start = input.departure ? { id: undefined, address: input.departure } : startId ? await db.startLocations.get(startId) : undefined;
  if (!start) throw new Error("Kein Standard-Startort");

  const purpose = input.purpose ?? "Unterrichtsbesuch";
  const duration = defaultDuration(profile, purpose);
  const startTime = input.startTime ?? "";
  if (!startTime) throw new Error("Bitte einen Beginn angeben.");
  const endTime = input.endTime ?? endForNewStart("", "", startTime, duration) ?? "";
  const km = await resolveRoundTrip(start.address, school.address, fetcher);

  const chained = input.chainDates?.length ? await chainCandidates(student.id, input.chainDates, startTime) : {};

  const created: Visit[] = [];
  const skipped: string[] = [];
  const replaced: string[] = [];
  for (const date of [...new Set(input.dates)].sort()) {
    if (existing.some((v) => v.date === date && (!isPlanned(v) || !!v.invoiceId))) {
      skipped.push(date);
      continue;
    }
    replaced.push(...existing.filter((v) => v.date === date && isPlanned(v)).map((v) => v.id));
    const prev = chained[date];
    const from = prev ? prev.destination : start.address;
    const dist = prev ? await resolveRoundTrip(prev.destination, school.address, fetcher) : km;
    created.push({
      id: newId(),
      cycleId: student.cycleId,
      studentId: student.id,
      date,
      purpose,
      departure: from,
      departureStartLocationId: prev ? undefined : start.id,
      destination: school.address,
      startTime,
      endTime,
      vehicle: "car",
      distanceKm: dist ?? undefined,
      distanceSource: dist ? "computed" : "manual",
      passengers: 0,
    });
  }
  await db.visits.bulkDelete(replaced);
  await db.visits.bulkAdd(created);
  return { created, skipped, replaced: replaced.length };
}

export const todayISO = () => format(new Date(), "yyyy-MM-dd");

/** Planned visit of the same student on the same day (a manual entry may replace it). */
export async function findPlannedMatch(studentId: string | undefined, date: string, excludeId?: string) {
  if (!studentId) return undefined;
  return (await db.visits.where("studentId").equals(studentId).toArray()).find((v) => !v.invoiceId && isPlanned(v) && v.date === date && v.id !== excludeId);
}

/** Marks visits as handed in (date) or, with `undefined`, open again. */
export const setSettled = (ids: string[], settledAt: string | undefined) =>
  changeBillingFlags(ids, { settledAt });

/** Takes visits out of the reimbursement (true) or, with false, puts them back. */
export const setExcluded = (ids: string[], excluded: boolean) =>
  changeBillingFlags(ids, { excluded: excluded || undefined });

/** Marks visits as already settled elsewhere (date) or, with `undefined`, open again. */
export const setPaid = (ids: string[], paidAt: string | undefined) =>
  changeBillingFlags(ids, { paidAt });

async function changeBillingFlags(ids: string[], patch: Partial<Visit>) {
  await db.transaction("rw", db.visits, async () => {
    const visits = await db.visits.where("id").anyOf(ids).toArray();
    if (visits.some((v) => v.invoiceId)) throw new Error("Bitte den Abrechnungsstatus über die zugehörige Abrechnung ändern.");
    await db.visits.where("id").anyOf(ids).modify(patch);
  });
}

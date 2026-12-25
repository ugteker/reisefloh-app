import { db } from "@/lib/db/db";
import { resolveOneWayMin } from "@/lib/distance/cache";
import type { Address, GrossBreakdown, Visit } from "@/lib/db/types";
import { addressKey } from "@/lib/distance/distance";
import type { CalendarImportProposal } from "./types";

export const PREP_KEY = "calendar-import-prep";
export const POST_KEY = "calendar-import-post";
export const PREP_CHOICES = [0, 10, 15, 25, 30, 45, 60];
export const POST_CHOICES = [0, 10, 15, 20, 30, 45, 60];

/** Time before arrival (preparation) and after the visit (debrief), on top of driving. */
export interface Buffers { prep: number; post: number }
const stored = (key: string, fallback: number) => {
  const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(key);
  return raw === null ? fallback : Number(raw) || 0;
};
export const storedBuffers = (): Buffers => ({ prep: stored(PREP_KEY, 30), post: stored(POST_KEY, 60) });
export const saveBuffers = (b: Buffers) => {
  localStorage.setItem(PREP_KEY, String(b.prep));
  localStorage.setItem(POST_KEY, String(b.post));
};

const STEP = 5;
const toMin = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Calendar times are net teaching times; the sheet needs departure to return. Rounded outwards to 5 minutes. */
export function travelWindow(start: string, end: string, oneWayMin: number, { prep, post }: Buffers = { prep: 0, post: 0 }) {
  const s = Math.max(0, Math.floor((toMin(start) - oneWayMin - prep) / STEP) * STEP);
  const e = Math.min(23 * 60 + 59, Math.ceil((toMin(end) + post + oneWayMin) / STEP) * STEP);
  return { startTime: toTime(s), endTime: toTime(e) };
}

const complete = (a: Address) => !!a.street.trim() && !!a.postcode.trim() && !!a.city.trim();

/** Turns the net teaching times of open visits into departure-to-return times, once per visit (gross). */
export async function applyGrossTimes(cycleId: string, buffers: Buffers, minutes = resolveOneWayMin): Promise<{ done: number; failed: number }> {
  const visits = (await db.visits.where("cycleId").equals(cycleId).toArray())
    .filter((v) => !v.gross && !v.settledAt && v.startTime && v.endTime && complete(v.departure) && complete(v.destination));
  let done = 0;
  let failed = 0;
  for (const v of visits) {
    const min = await minutes(v.departure, v.destination);
    if (min === null) { failed++; continue; }
    await db.visits.update(v.id, { ...travelWindow(v.startTime, v.endTime, min, buffers), gross: breakdown(v.startTime, v.endTime, min, buffers) });
    done++;
  }
  return { done, failed };
}

/** Restores the net teaching times of all unsettled visits that were adjusted before. Visits flagged by the old `grossTimes` marker carry no breakdown, so their net times are estimated back from the route and the given buffers. */
export async function resetGrossTimes(cycleId: string, buffers: Buffers = storedBuffers(), minutes = resolveOneWayMin): Promise<number> {
  const all = (await db.visits.where("cycleId").equals(cycleId).toArray()).filter((v) => !v.settledAt);
  let n = 0;
  for (const v of all) {
    if (v.gross) {
      await db.visits.update(v.id, { startTime: v.gross.netStart, endTime: v.gross.netEnd, gross: undefined });
      n++;
    } else if ((v as { grossTimes?: boolean }).grossTimes && v.startTime && v.endTime) {
      const min = await minutes(v.departure, v.destination);
      if (min === null) continue;
      const round = (m: number) => Math.round(m / STEP) * STEP;
      await db.visits.update(v.id, {
        startTime: toTime(Math.max(0, round(toMin(v.startTime) + min + buffers.prep))),
        endTime: toTime(Math.max(0, round(toMin(v.endTime) - buffers.post - min))),
        grossTimes: undefined,
      } as Partial<typeof v>);
      n++;
    }
  }
  return n;
}

const breakdown = (netStart: string, netEnd: string, min: number, b: Buffers): GrossBreakdown => ({ netStart, netEnd, driveMin: Math.round(min), prepMin: b.prep, postMin: b.post });

export async function prepareGrossEdit(original: Visit, draft: Visit, remove: boolean, minutes = resolveOneWayMin): Promise<{ visit: Visit; result: "unchanged" | "removed" | "recalculated" | "failed" }> {
  const gross = original.gross;
  if (!gross) return { visit: draft, result: "unchanged" };
  if (remove) return { visit: { ...draft, gross: undefined }, result: "removed" };
  const sameRoute = addressKey(original.departure) === addressKey(draft.departure) && addressKey(original.destination) === addressKey(draft.destination);
  if (sameRoute && draft.startTime === gross.netStart && draft.endTime === gross.netEnd) {
    return { visit: { ...draft, startTime: original.startTime, endTime: original.endTime, gross }, result: "unchanged" };
  }
  const drive = sameRoute ? gross.driveMin : await minutes(draft.departure, draft.destination);
  if (drive === null) return { visit: { ...draft, gross: undefined }, result: "failed" };
  const buffers = { prep: gross.prepMin, post: gross.postMin };
  return { visit: { ...draft, ...travelWindow(draft.startTime, draft.endTime, drive, buffers), gross: breakdown(draft.startTime, draft.endTime, drive, buffers) }, result: "recalculated" };
}

/** "Unterricht 10:00–12:00 · davor 23 min Anfahrt + 30 min Vorbereitung · danach 60 min Nachbesprechung + 23 min Rückfahrt" */
export const grossText = (g: GrossBreakdown) =>
  `Unterricht ${g.netStart}–${g.netEnd} · davor ${g.driveMin} min Anfahrt${g.prepMin ? ` + ${g.prepMin} min Vorbereitung` : ""} · danach ${g.postMin ? `${g.postMin} min Nachbesprechung + ` : ""}${g.driveMin} min Rückfahrt`;

/** Sets start/end of every proposal with a known route: start minus drive and preparation, end plus debrief and drive. Returns how many had no route. */
export async function applyTravelTimes(
  proposals: CalendarImportProposal[],
  buffers: Buffers = { prep: 0, post: 0 },
  minutes: (from: Address, to: Address) => Promise<number | null> = resolveOneWayMin,
): Promise<{ proposals: CalendarImportProposal[]; failed: number }> {
  const memo = new Map<string, Promise<number | null>>();
  const lookup = (from: Address, to: Address) => {
    const k = `${from.street}|${from.postcode}|${to.street}|${to.postcode}`;
    if (!memo.has(k)) memo.set(k, minutes(from, to));
    return memo.get(k)!;
  };
  let failed = 0;
  const next: CalendarImportProposal[] = [];
  for (const p of proposals) {
    const { startTime, endTime } = p.event;
    if (!startTime || !endTime || !p.visit.studentId || !complete(p.visit.departure) || !complete(p.visit.destination)) {
      next.push(p);
      continue;
    }
    const min = await lookup(p.visit.departure, p.visit.destination);
    if (min === null) {
      failed++;
      next.push(p);
      continue;
    }
    next.push({ ...p, travelMin: Math.round(min), gross: breakdown(startTime, endTime, min, buffers), visit: { ...p.visit, ...travelWindow(startTime, endTime, min, buffers) } });
  }
  return { proposals: next, failed };
}

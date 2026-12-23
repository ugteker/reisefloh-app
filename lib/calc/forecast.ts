import { RATES } from "./rates";
import { allowance, isClaimed, isPlanned, rowCalc, totals, type Totals } from "./calc";
import type { Student, Visit } from "@/lib/db/types";

export const DEFAULT_VISITS_PER_STUDENT = 5;

const cents = (n: number) => Math.round(n * 100) / 100;

/** Expected payout of one future visit: round-trip km by car plus the allowance of the default times. */
export function estimateVisitCost(roundTripKm: number, durationMin: number): number {
  return cents(roundTripKm * RATES.carPerKm + allowance(durationMin));
}

export interface StudentForecast {
  visits: number;
  km: number;
  payout: number;
  remaining: number;
  /** Expected payout of the remaining visits; null when no route is known for this student's school. */
  remainingPayout: number | null;
}

export interface CycleForecast {
  perStudent: Map<string, StudentForecast>;
  /** All visits of the cycle, including those without a student. */
  total: Totals & { visits: number; km: number };
  /** Visits already settled or paid. */
  settled: Totals & { visits: number; km: number };
  submitted: Totals & { visits: number; km: number };
  paid: Totals & { visits: number; km: number };
  plannedVisits: number;
  doneVisits: number;
  remainingVisits: number;
  /** Open past visits (actual) plus the estimate for visits still missing to reach the target. */
  remainingPayout: number;
  /** Estimated round-trip km of the remaining visits (students with a known route only). */
  remainingKm: number;
  /** Planned (unconfirmed) visits; already part of the remaining figures, shown as "davon geplant". */
  scheduledVisits: number;
  scheduledPayout: number;
  /** Students with remaining visits but no known route, so their cost is missing in remainingPayout. */
  unestimated: number;
}

/** costPerVisit: student id -> expected payout of one more visit (null = unknown). */
export function forecast(
  allVisits: Visit[],
  students: Student[],
  target: number,
  costPerVisit: Record<string, number | null>,
  kmPerVisit: Record<string, number | null> = {},
): CycleForecast {
  const visits = allVisits.filter((v) => isClaimed(v));
  const perStudent = new Map<string, StudentForecast>();
  let doneVisits = 0;
  let remainingVisits = 0;
  let remainingPayout = 0;
  let remainingKm = 0;
  let unestimated = 0;

  for (const s of students) {
    const t = totals(visits.filter((v) => v.studentId === s.id).map(rowCalc));
    const n = visits.filter((v) => v.studentId === s.id).length;
    const remaining = Math.max(0, target - n);
    const cost = costPerVisit[s.id] ?? null;
    const rp = cost === null ? null : cents(cost * remaining);
    perStudent.set(s.id, { visits: n, km: t.carKm + t.twoWheelerKm, payout: t.payout, remaining, remainingPayout: rp });
    doneVisits += n;
    remainingVisits += remaining;
    if (rp === null) unestimated += remaining > 0 ? 1 : 0;
    else {
      remainingPayout += rp;
      remainingKm += (kmPerVisit[s.id] ?? 0) * remaining;
    }
  }

  const all = totals(visits.filter((v) => !v.excluded).map(rowCalc));
  const settledVisits = visits.filter((v) => v.settledAt || v.paidAt);
  const settledTotals = totals(settledVisits.map(rowCalc));
  const submittedVisits = visits.filter((v) => v.settledAt && !v.paidAt && !v.excluded);
  const paidVisits = visits.filter((v) => v.paidAt && !v.excluded);
  const submittedTotals = totals(submittedVisits.map(rowCalc));
  const paidTotals = totals(paidVisits.map(rowCalc));
  // past visits not yet settled or paid are still money to come, at their actual value
  const openTotals = totals(visits.filter((v) => !v.settledAt && !v.paidAt && !v.excluded).map(rowCalc));
  const scheduled = allVisits.filter((v) => isPlanned(v) && v.studentId);
  return {
    perStudent,
    total: { ...all, visits: visits.length, km: all.carKm + all.twoWheelerKm },
    settled: { ...settledTotals, visits: settledVisits.length, km: settledTotals.carKm + settledTotals.twoWheelerKm },
    submitted: { ...submittedTotals, visits: submittedVisits.length, km: submittedTotals.carKm + submittedTotals.twoWheelerKm },
    paid: { ...paidTotals, visits: paidVisits.length, km: paidTotals.carKm + paidTotals.twoWheelerKm },
    plannedVisits: students.length * target,
    doneVisits,
    remainingVisits,
    remainingPayout: cents(remainingPayout + openTotals.payout),
    remainingKm: Math.round(remainingKm + openTotals.carKm + openTotals.twoWheelerKm),
    scheduledVisits: scheduled.length,
    scheduledPayout: cents(totals(scheduled.map(rowCalc)).payout),
    unestimated,
  };
}

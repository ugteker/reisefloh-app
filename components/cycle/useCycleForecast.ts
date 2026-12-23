import { useLiveQuery } from "dexie-react-hooks";
import { defaultDuration, isClaimed } from "@/lib/calc/calc";
import { DEFAULT_VISITS_PER_STUDENT, estimateVisitCost, forecast } from "@/lib/calc/forecast";
import { db } from "@/lib/db/db";
import { getProfile } from "@/lib/db/profile";
import { getCachedOneWay } from "@/lib/distance/cache";
import { roundTripKm } from "@/lib/distance/distance";
import type { CourseCycle } from "@/lib/db/types";

/** Live payout figures for a cycle; future visits are priced from the cached route start -> school. */
export function useCycleForecast(cycle: CourseCycle) {
  return useLiveQuery(async () => {
    const [visits, students, schools, profile] = await Promise.all([
      db.visits.where("cycleId").equals(cycle.id).toArray(),
      db.students.where("cycleId").equals(cycle.id).toArray(),
      db.schools.where("cycleId").equals(cycle.id).toArray(),
      getProfile(),
    ]);
    const start = profile.defaultStartLocationId ? await db.startLocations.get(profile.defaultStartLocationId) : undefined;
    const duration = defaultDuration(profile, "Unterrichtsbesuch") ?? 0;
    const costPerVisit: Record<string, number | null> = {};
    const kmPerVisit: Record<string, number | null> = {};
    for (const s of students) {
      const school = schools.find((x) => x.id === s.schoolId);
      const oneWay = start && school ? await getCachedOneWay(start.address, school.address) : undefined;
      kmPerVisit[s.id] = oneWay === undefined ? null : roundTripKm(oneWay);
      costPerVisit[s.id] = oneWay === undefined ? null : estimateVisitCost(roundTripKm(oneWay), duration);
    }
    const target = cycle.visitsPerStudent ?? DEFAULT_VISITS_PER_STUDENT;
    return {
      target,
      ...forecast(visits, students, target, costPerVisit, kmPerVisit),
      submittedMissingKm: visits.filter((v) => isClaimed(v) && v.settledAt && !v.paidAt && !v.excluded && !v.distanceKm).length,
      paidMissingKm: visits.filter((v) => isClaimed(v) && v.paidAt && !v.excluded && !v.distanceKm).length,
    };
  }, [cycle.id, cycle.visitsPerStudent]);
}

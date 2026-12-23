import { describe, expect, it } from "vitest";
import { estimateVisitCost, forecast } from "@/lib/calc/forecast";
import { isPlanned } from "@/lib/calc/calc";
import { paginate } from "@/lib/calc/paginate";
import type { Student, Visit } from "@/lib/db/types";

const students = [
  { id: "a", name: "Anna", schoolId: "s1" },
  { id: "b", name: "Ben", schoolId: "s2" },
] as Student[];
const v = (id: string, studentId: string | undefined, km: number) =>
  ({ id, studentId, vehicle: "car", distanceKm: km, passengers: 0, startTime: "08:00", endTime: "09:00" }) as Visit;

describe("estimateVisitCost", () => {
  it("round-trip km by car plus the allowance of the default duration", () => {
    expect(estimateVisitCost(100, 180)).toBeCloseTo(35);
    expect(estimateVisitCost(100, 9 * 60)).toBeCloseTo(41);
  });
});

describe("forecast", () => {
  const visits = [v("1", "a", 100), v("2", "a", 50), v("3", undefined, 20)];

  it("sums per student, counts remaining visits against the target, prices them", () => {
    const f = forecast(visits, students, 5, { a: 35, b: 20 });
    expect(f.perStudent.get("a")).toMatchObject({ visits: 2, km: 150, remaining: 3, remainingPayout: 105 });
    expect(f.perStudent.get("b")).toMatchObject({ visits: 0, remaining: 5, remainingPayout: 100 });
    expect(f.total).toMatchObject({ visits: 3, km: 170 });
    expect(f.total.payout).toBeCloseTo(170 * 0.35);
    expect(f.plannedVisits).toBe(10);
    expect(f.doneVisits).toBe(2);
    expect(f.remainingVisits).toBe(8);
    expect(f.remainingPayout).toBe(264.5);
    expect(f.remainingKm).toBe(170);
  });
  it("leaves students without a known route out and reports them", () => {
    const f = forecast(visits, students, 5, { a: 35, b: null });
    expect(f.perStudent.get("b")!.remainingPayout).toBeNull();
    expect(f.remainingPayout).toBe(164.5);
    expect(f.unestimated).toBe(1);
  });
  it("counts settled or paid visits as settled and leaves them out of what is still expected", () => {
    const f = forecast([{ ...v("1", "a", 100), settledAt: "2026-01-01" }, { ...v("2", "a", 50), paidAt: "2026-01-02" }, v("3", "a", 20)], students, 5, { a: 35, b: 20 });
    expect(f.settled).toMatchObject({ visits: 2, km: 150 });
    expect(f.submitted).toMatchObject({ visits: 1, km: 100, payout: 35 });
    expect(f.paid).toMatchObject({ visits: 1, km: 50, payout: 17.5 });
    expect(f.remainingPayout).toBeCloseTo(2 * 35 + 5 * 20 + 20 * 0.35);
  });
  it("leaves excluded visits out of all money but still counts them as done", () => {
    const f = forecast([{ ...v("1", "a", 100), excluded: true }, v("2", "a", 50)], students, 5, { a: 35, b: 20 });
    expect(f.doneVisits).toBe(2);
    expect(f.total.km).toBe(50);
    expect(f.remainingPayout).toBeCloseTo(3 * 35 + 5 * 20 + 50 * 0.35);
  });
  it("ignores planned visits: not done, not in totals, still remaining", () => {
    const f = forecast([...visits, { ...v("4", "b", 80), date: "2099-01-01" }], students, 5, { a: 35, b: 20 });
    expect(f.perStudent.get("b")).toMatchObject({ visits: 0, km: 0, remaining: 5 });
    expect(f.total.visits).toBe(3);
    expect(f.doneVisits).toBe(2);
  });
  it("never goes negative when a student has more visits than planned", () => {
    const f = forecast(visits, students, 1, { a: 35, b: 20 });
    expect(f.perStudent.get("a")).toMatchObject({ remaining: 0, remainingPayout: 0 });
  });
});

describe("multi-day visits", () => {
  const trip = { id: "m", cycleId: "c", date: "2026-03-02", endDate: "2026-03-04", purpose: "sonstiges Dienstgeschäft", startTime: "09:00", endTime: "17:00", vehicle: "car", distanceKm: 200, distanceSource: "manual", passengers: 0 } as unknown as Visit;

  it("becomes one sheet row per day with outward and return km on first and last day", () => {
    const [page] = paginate([trip]);
    expect(page.visits.map((v) => [v.date, v.startTime, v.endTime, v.distanceKm])).toEqual([
      ["2026-03-02", "09:00", "24:00", 100],
      ["2026-03-03", "00:00", "24:00", undefined],
      ["2026-03-04", "00:00", "17:00", 100],
    ]);
    expect(page.totals.carKm).toBe(200);
    expect(page.totals.allowance).toBe(36);
  });

  it("stays planned until its last day has ended", () => {
    expect(isPlanned(trip, new Date("2026-03-03T12:00:00"))).toBe(true);
    expect(isPlanned(trip, new Date("2026-03-04T18:00:00"))).toBe(false);
  });
});

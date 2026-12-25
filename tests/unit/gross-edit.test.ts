import { describe, expect, it, vi } from "vitest";
import { prepareGrossEdit } from "@/lib/calendar/travel";
import type { Visit } from "@/lib/db/types";

const home = { street: "A 1", postcode: "44100", city: "Dortmund" };
const school = { street: "B 2", postcode: "44100", city: "Dortmund" };
const original: Visit = {
  id: "v", cycleId: "c", date: "2026-01-01", purpose: "Unterrichtsbesuch",
  departure: home, destination: school, startTime: "07:15", endTime: "10:45",
  vehicle: "car", distanceSource: "manual", passengers: 0,
  gross: { netStart: "08:00", netEnd: "10:00", driveMin: 15, prepMin: 30, postMin: 30 },
};
const draft = { ...original, startTime: "08:00", endTime: "10:00", gross: undefined };

describe("prepareGrossEdit", () => {
  it("preserves gross times when only unrelated fields change", async () => {
    const result = await prepareGrossEdit(original, { ...draft, date: "2026-01-02" }, false);
    expect(result).toMatchObject({ result: "unchanged", visit: { date: "2026-01-02", startTime: "07:15", endTime: "10:45", gross: original.gross } });
  });
  it("recalculates edited teaching times with the saved buffers", async () => {
    const resolve = vi.fn();
    const result = await prepareGrossEdit(original, { ...draft, startTime: "09:00", endTime: "11:00" }, false, resolve);
    expect(result).toMatchObject({ result: "recalculated", visit: { startTime: "08:15", endTime: "11:45", gross: { netStart: "09:00", netEnd: "11:00", prepMin: 30, postMin: 30 } } });
    expect(resolve).not.toHaveBeenCalled();
  });
  it("uses the new route or retains net times when routing fails", async () => {
    const changed = { ...draft, departure: { ...home, street: "C 3" } };
    const success = await prepareGrossEdit(original, changed, false, async () => 25);
    expect(success).toMatchObject({ result: "recalculated", visit: { startTime: "07:05", endTime: "10:55", gross: { driveMin: 25 } } });
    const failure = await prepareGrossEdit(original, changed, false, async () => null);
    expect(failure).toMatchObject({ result: "failed", visit: { startTime: "08:00", endTime: "10:00" } });
    expect(failure.visit.gross).toBeUndefined();
  });
  it("removes the calculation only from the edited visit", async () => {
    const result = await prepareGrossEdit(original, draft, true);
    expect(result.visit).toMatchObject({ startTime: "08:00", endTime: "10:00" });
    expect(result.visit.gross).toBeUndefined();
    expect(original.gross).toBeDefined();
  });
});

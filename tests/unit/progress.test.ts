import { describe, expect, it } from "vitest";
import { visitProgress } from "@/lib/calc/progress";

const buffers = { prep: 30, post: 60 };
// teaching 10:00-11:00, 20 min drive, 30 min prep -> leave 09:10, back 12:20
const visit = { date: "2026-12-15", startTime: "10:00", endTime: "11:00" };
const at = (h: number, m: number) => new Date(2026, 11, 15, h, m);

describe("visitProgress", () => {
  it("is unknown before departure, after return, on other days or without a drive time", () => {
    expect(visitProgress(visit, 20, buffers, at(9, 0))).toBeUndefined();
    expect(visitProgress(visit, 20, buffers, at(12, 30))).toBeUndefined();
    expect(visitProgress(visit, 20, buffers, new Date(2026, 11, 16, 10, 30))).toBeUndefined();
    expect(visitProgress(visit, undefined, buffers, at(10, 30))).toBeUndefined();
  });

  it("splits the day into phases and finds the current one", () => {
    const p = visitProgress(visit, 20, buffers, at(9, 20))!;
    expect(p.segments.map((s) => [s.phase, s.minutes])).toEqual([["drive", 20], ["prep", 30], ["visit", 60], ["post", 60], ["back", 20]]);
    expect(p.current).toBe("drive");
    expect(p.minutesLeft).toBe(10);
    expect(p.totalLeft).toBe(180);
    expect(p.homeAt).toBe("12:20");
    expect(p.segments[0].done).toBe(0.5);
    expect(visitProgress(visit, 20, buffers, at(10, 30))!.current).toBe("visit");
    expect(visitProgress(visit, 20, buffers, at(12, 10))!.current).toBe("back");
  });

  it("uses the stored phases of visits with gross times", () => {
    const gross = { netStart: "10:00", netEnd: "11:00", driveMin: 20, prepMin: 15, postMin: 30 };
    const g = { date: "2026-12-15", startTime: "09:25", endTime: "11:50", gross };
    const p = visitProgress(g, undefined, buffers, at(11, 20))!;
    expect(p.current).toBe("post");
    expect(p.segments.map((s) => s.minutes)).toEqual([20, 15, 60, 30, 20]);
  });

  it("chains visits on the same day: drive on instead of home, total time up to the last drive home", () => {
    const second = { date: "2026-12-15", startTime: "12:30", endTime: "13:30" };
    const day = { homeAt: "15:00" };
    const first = visitProgress(visit, 20, buffers, at(11, 50), { ...day, nextDriveMin: 30 })!;
    expect(first.current).toBe("post");
    expect(first.segments.map((s) => s.phase)).toEqual(["drive", "prep", "visit", "post", "onward"]);
    expect(visitProgress(visit, 20, buffers, at(12, 10), { ...day, nextDriveMin: 30 })!.current).toBe("onward");
    expect(first.totalLeft).toBe(190);
    expect(first.homeAt).toBe("15:00");
    // the follow-up visit starts at its preparation, the drive there belongs to the visit before
    const p = visitProgress(second, 30, buffers, at(12, 10), { ...day, hasPrevious: true })!;
    expect(p.segments.map((s) => s.phase)).toEqual(["prep", "visit", "post", "back"]);
    expect(p.current).toBe("prep");
  });
});

import { describe, expect, it } from "vitest";
import { departureFor, returnFor } from "@/lib/calc/departure";

describe("departureFor", () => {
  it("subtracts drive and preparation from teaching start, rounded down to 5 minutes", () => {
    expect(departureFor({ startTime: "08:00" }, 23, 30)).toEqual({ leaveAt: "07:05", teachStart: "08:00", driveMin: 23, prepMin: 30 });
  });

  it("uses the stored departure of visits with gross times", () => {
    const gross = { netStart: "10:00", netEnd: "11:00", driveMin: 20, prepMin: 15, postMin: 30 };
    expect(departureFor({ startTime: "09:25", gross }, undefined, 30)).toEqual({ leaveAt: "09:25", teachStart: "10:00", driveMin: 20, prepMin: 15 });
  });

  it("is unknown without a drive time", () => {
    expect(departureFor({ startTime: "08:00" }, undefined, 30)).toBeUndefined();
  });
});

describe("returnFor", () => {
  it("adds debrief and drive back to the teaching end, rounded up to 5 minutes", () => {
    expect(returnFor({ endTime: "11:00" }, 23, 60)).toBe("12:25");
  });

  it("uses the stored end of visits with gross times", () => {
    const gross = { netStart: "10:00", netEnd: "11:00", driveMin: 20, prepMin: 15, postMin: 30 };
    expect(returnFor({ endTime: "11:50", gross }, undefined, 60)).toBe("11:50");
  });

  it("is unknown without a drive time", () => {
    expect(returnFor({ endTime: "11:00" }, undefined, 60)).toBeUndefined();
  });
});

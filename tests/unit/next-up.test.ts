import { describe, expect, it } from "vitest";
import { holidayName, isWeekend } from "@/lib/calc/holidays";
import { routeUrl, upcomingVisits } from "@/lib/calc/upcoming";
import { visitWarnings } from "@/lib/validation/warnings";

const v = (date: string, startTime = "08:00", extra = {}) => ({ date, startTime, settledAt: undefined, ...extra });

describe("holidays NRW", () => {
  it("computes Easter-based holidays", () => {
    expect(holidayName("2026-04-03")).toBe("Karfreitag");
    expect(holidayName("2026-04-06")).toBe("Ostermontag");
    expect(holidayName("2026-05-14")).toBe("Christi Himmelfahrt");
    expect(holidayName("2026-06-04")).toBe("Fronleichnam");
    expect(holidayName("2026-12-25")).toBe("1. Weihnachtstag");
    expect(holidayName("2026-12-09")).toBeUndefined();
  });
  it("detects weekends", () => {
    expect(isWeekend("2026-12-12")).toBe(true);
    expect(isWeekend("2026-12-09")).toBe(false);
  });
  it("warns on holiday and weekend, not on a normal day", () => {
    expect(visitWarnings({ date: "2026-12-25" }, [])[0]).toMatch(/Feiertag.*1\. Weihnachtstag/);
    expect(visitWarnings({ date: "2026-12-12" }, [])[0]).toMatch(/Wochenende/);
    expect(visitWarnings({ date: "2026-12-09" }, [])).toEqual([]);
  });
});

describe("upcomingVisits", () => {
  const today = new Date(2026, 11, 8);
  it("keeps all upcoming planned unsettled visits, sorted", () => {
    const list = [v("2026-12-15", "09:00"), v("2026-12-16"), v("2026-12-07"), v("2026-12-09", "10:00"), v("2026-12-09", "08:00"), v("2026-12-11", "08:00", { settledAt: "2026-12-01" }), v("2026-12-08")];
    expect(upcomingVisits(list, today).map((x) => `${x.date} ${x.startTime}`)).toEqual(["2026-12-08 08:00", "2026-12-09 08:00", "2026-12-09 10:00", "2026-12-15 09:00", "2026-12-16 08:00"]);
  });
  it("keeps today's visits until 18:00, even if already over", () => {
    const list = [v("2026-12-08", "08:00", { endTime: "09:00" }), v("2026-12-08", "11:00")];
    expect(upcomingVisits(list, new Date(2026, 11, 8, 17, 59)).map((x) => x.startTime)).toEqual(["08:00", "11:00"]);
    expect(upcomingVisits(list, new Date(2026, 11, 8, 18, 0))).toEqual([]);
  });
  it("builds a route link, preferring coordinates", () => {
    expect(routeUrl({ street: "A 1", postcode: "44135", city: "Dortmund", lat: 51.5, lon: 7.4 })).toContain("destination=51.5%2C7.4");
    expect(routeUrl({ street: "A 1", postcode: "44135", city: "Dortmund" })).toContain(encodeURIComponent("A 1, 44135 Dortmund"));
  });
});

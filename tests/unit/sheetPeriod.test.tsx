import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Sheet } from "@/components/sheet/Sheet";
import { paginate } from "@/lib/calc/paginate";
import type { TeacherProfile, Visit } from "@/lib/db/types";

const addr = { street: "Weg 1", postcode: "44227", city: "Dortmund" };
const profile = { fullName: "T", homeAddress: addr, stillTeachingAtSchool: false, bankName: "", iban: "", bic: "", accountKnown: false } as TeacherProfile;
const visit = (n: number): Visit => ({
  id: `v${n}`, cycleId: "c", date: `2026-${String(1 + Math.floor((n - 1) / 18)).padStart(2, "0")}-${String(1 + ((n - 1) % 18)).padStart(2, "0")}`,
  purpose: "Unterrichtsbesuch", departure: addr, destination: addr, startTime: "08:00", endTime: "09:00", vehicle: "car", distanceKm: 10, distanceSource: "manual", passengers: 0,
});

describe("Sheet", () => {
  it("states on every page the period of that page's own visits", () => {
    const pages = paginate(Array.from({ length: 20 }, (_, i) => visit(i + 1)));
    const html = renderToStaticMarkup(<Sheet profile={profile} pages={pages} printDate="2026-03-01" />);
    expect(html).toContain("01.01.2026 – 18.01.2026");
    expect(html).toContain("01.02.2026 – 02.02.2026");
  });
});

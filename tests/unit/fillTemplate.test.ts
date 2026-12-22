import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { paginate } from "@/lib/calc/paginate";
import { fillPage } from "@/lib/export/fillTemplate";
import type { TeacherProfile, Visit } from "@/lib/db/types";

const addr = (street: string, city: string) => ({ street, postcode: "44137", city });

const profile = {
  id: "profile",
  fullName: "Test Person",
  homeAddress: addr("Teststr. 1", "Essen"),
  stillTeachingAtSchool: true,
  bankName: "Testbank",
  iban: "DE00123456789012345678",
  bic: "TESTDEFF",
  accountKnown: true,
  setupComplete: true,
} as TeacherProfile;

const visit = {
  id: "v1",
  cycleId: "c",
  date: "2026-06-22",
  purpose: "Unterrichtsbesuch",
  departure: addr("Teststr. 1", "Essen"),
  destination: addr("Schulweg 5", "Bochum"),
  startTime: "09:30",
  endTime: "13:30",
  distanceKm: 32,
  vehicle: "car",
  passengers: 0,
} as unknown as Visit;

describe("fillPage", () => {
  it("fills the real template and keeps it a valid package", async () => {
    const tpl = readFileSync("public/template/rka.xlsx");
    const [page] = paginate([visit]);
    const blob = await fillPage(tpl.buffer.slice(tpl.byteOffset, tpl.byteOffset + tpl.byteLength) as ArrayBuffer, profile, page);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
    expect(sheet).toContain("Test Person");
    expect(sheet).toContain("Schulweg 5");
    expect(zip.file("xl/calcChain.xml")).toBeNull();
    expect(await zip.file("xl/sharedStrings.xml")!.async("string")).not.toContain("Öykü");
  });
});

describe("fillPage calculation", () => {
  const load = async (visits: Visit[]) => {
    const tpl = readFileSync("public/template/rka.xlsx");
    const [page] = paginate(visits);
    const blob = await fillPage(tpl.buffer.slice(tpl.byteOffset, tpl.byteOffset + tpl.byteLength) as ArrayBuffer, profile, page);
    return (await (await JSZip.loadAsync(await blob.arrayBuffer())).file("xl/worksheets/sheet1.xml")!.async("string"));
  };

  it("writes the payout as cached value and uses minute-exact allowance formulas on every row", async () => {
    const sheet = await load([visit, { ...visit, id: "v2", date: "2026-06-23", startTime: "08:00", endTime: "19:00" }]);
    // 32 km + 32 km car = 64 * 0.35, allowance 0 + 6
    expect(sheet).toMatch(/<c r="N54"[^>]*><f>[^<]*<\/f><v>28.4<\/v>/);
    expect(sheet).toMatch(/<c r="N18"[^>]*><f>[^<]*ROUND\(M18\*1440,0\)&lt;=ROUND\(\$L\$10\*1440,0\)/);
    expect(sheet).not.toContain("M16&lt;=$K$10");
  });
});

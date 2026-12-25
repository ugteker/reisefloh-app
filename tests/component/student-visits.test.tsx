import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudentList } from "@/components/cycle/StudentList";
import { db } from "@/lib/db/db";
import type { Address, CourseCycle, Visit } from "@/lib/db/types";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

const cycle: CourseCycle = { id: "cycle", name: "Test", startDate: "2025-01-01", endDate: "2027-01-01", active: true };
const home: Address = { street: "Heimweg 1", postcode: "44100", city: "Dortmund" };
const school: Address = { street: "Schulweg 2", postcode: "44100", city: "Dortmund" };
const custom: Address = { street: "Andere Straße 3", postcode: "44100", city: "Dortmund" };
const visit = (id: string, departure: Address, extra: Partial<Visit> = {}): Visit => ({
  id, cycleId: cycle.id, studentId: "student", date: "2025-01-01", purpose: "Unterrichtsbesuch",
  departure, destination: school, startTime: "08:00", endTime: "09:00", vehicle: "car",
  distanceKm: 20, distanceSource: "manual", passengers: 0, ...extra,
});

describe("StudentList visit departures", () => {
  beforeEach(async () => {
    await Promise.all([db.students.clear(), db.schools.clear(), db.visits.clear(), db.startLocations.clear()]);
  });
  afterEach(cleanup);

  it("shows a named home or school and a useful fallback for other departure addresses", async () => {
    await db.students.add({ id: "student", cycleId: cycle.id, name: "Alex", schoolId: "school" });
    await db.schools.add({ id: "school", cycleId: cycle.id, name: "Beispielschule", address: school });
    await db.startLocations.add({ id: "home", name: "Zuhause", kind: "home", address: home });
    await db.visits.bulkAdd([
      visit("home", home, { departureStartLocationId: "home" }),
      visit("school", school),
      visit("custom", custom, { departureStartLocationId: "home" }),
    ]);

    render(<StudentList cycle={cycle} />);
    const buttons = await screen.findAllByRole("button", { name: /Alex/ });
    await userEvent.click(buttons.find((button) => button.hasAttribute("aria-expanded"))!);
    const lists = await screen.findAllByRole("list");
    const rows = within(lists[0]).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(within(lists[0]).getByText("Zuhause").closest("[title]")).toHaveAttribute("title", "Heimweg 1, 44100 Dortmund");
    expect(within(lists[0]).getByText("Beispielschule")).toBeInTheDocument();
    expect(within(lists[0]).getByText("Andere Straße 3")).toBeInTheDocument();
  });

  it("shows the start time and expands gross details only for adjusted visits", async () => {
    await db.students.add({ id: "student", cycleId: cycle.id, name: "Alex", schoolId: "school" });
    await db.schools.add({ id: "school", cycleId: cycle.id, name: "Beispielschule", address: school });
    await db.visits.bulkAdd([
      visit("gross", home, { startTime: "07:15", endTime: "10:45", gross: { netStart: "08:00", netEnd: "10:00", driveMin: 15, prepMin: 30, postMin: 30 } }),
      visit("plain", home),
    ]);

    render(<StudentList cycle={cycle} />);
    const buttons = await screen.findAllByRole("button", { name: /Alex/ });
    await userEvent.click(buttons.find((button) => button.hasAttribute("aria-expanded"))!);
    const gross = document.querySelector<HTMLElement>('[data-visit="gross"]')!;
    const plain = document.querySelector<HTMLElement>('[data-visit="plain"]')!;
    expect(within(gross).getByText(/07:15/)).toBeVisible();
    expect(within(plain).getByText(/08:00/)).toBeVisible();
    expect(within(plain).getByText("Dauer: 1:00 h")).toBeVisible();
    expect(within(plain).queryByText(/Brutto/)).not.toBeInTheDocument();

    const disclosure = within(gross).getByText(/Brutto/).closest("summary")!;
    const detail = within(gross).getByText(/Unterricht 08:00–10:00/);
    expect(detail).not.toBeVisible();
    await userEvent.click(disclosure);
    expect(detail).toBeVisible();
    await userEvent.click(disclosure);
    expect(detail).not.toBeVisible();
  });
});

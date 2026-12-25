import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AllVisits } from "@/components/cycle/AllVisits";
import { db } from "@/lib/db/db";
import type { Visit } from "@/lib/db/types";

const address = { street: "", postcode: "", city: "Dortmund" };
const visit = (id: string, overrides: Partial<Visit> = {}): Visit => ({
  id,
  cycleId: "cycle",
  date: "2099-01-01",
  purpose: "Unterrichtsbesuch",
  departure: address,
  destination: address,
  startTime: "08:00",
  endTime: "09:00",
  vehicle: "car",
  distanceSource: "manual",
  passengers: 0,
  ...overrides,
});

describe("AllVisits", () => {
  beforeEach(async () => {
    await db.visits.clear();
    await db.students.clear();
  });

  afterEach(() => cleanup());

  it("shows all active-cycle visits in chronological order with status and today", async () => {
    const today = format(new Date(), "yyyy-MM-dd");
    await db.students.bulkAdd([
      { id: "alex", cycleId: "cycle", name: "Alex Beispiel", schoolId: "school" },
      { id: "sam", cycleId: "cycle", name: "Sam Muster", schoolId: "school" },
    ]);
    await db.visits.bulkAdd([
      visit("later", { date: today, startTime: "23:00", endTime: "23:59", studentId: "sam" }),
      visit("no-time", { date: today, startTime: "", settledAt: "2026-01-01" }),
      visit("earlier", { date: today, startTime: "00:00", endTime: "00:01", studentId: "alex" }),
      visit("other", { cycleId: "another" }),
    ]);
    render(<AllVisits cycleId="cycle" onShowPeople={vi.fn()} />);

    const rows = await screen.findAllByRole("listitem");
    expect(rows.map((row) => within(row).getByRole("link").getAttribute("href")))
      .toEqual(["/besuche/no-time", "/besuche/earlier", "/besuche/later"]);
    expect(within(rows[0]).getByText("Abgegeben")).toBeVisible();
    expect(within(rows[0]).getByText("Dauer: unbekannt")).toBeVisible();
    expect(within(rows[0]).queryByText(/Uhr/)).not.toBeInTheDocument();
    expect(within(rows[1]).getByText("Alex Beispiel")).toBeVisible();
    expect(within(rows[1]).getByText("Dauer: 0:01 h")).toBeVisible();
    expect(within(rows[1]).getByText("Durchgeführt")).toBeVisible();
    expect(within(rows[2]).getByText("Sam Muster")).toBeVisible();
    expect(within(rows[2]).getByText("Geplant")).toBeVisible();
    expect(screen.getAllByText("Heute")).toHaveLength(3);
  });

  it("distinguishes draft, submitted and paid visits", async () => {
    await db.visits.bulkAdd([
      visit("draft", { invoiceId: "draft", date: "2025-01-01" }),
      visit("submitted", { invoiceId: "submitted", settledAt: "2025-02-01", date: "2025-01-02" }),
      visit("paid", { invoiceId: "paid", settledAt: "2025-02-01", paidAt: "2025-03-01", date: "2025-01-03" }),
    ]);
    render(<AllVisits cycleId="cycle" onShowPeople={vi.fn()} />);
    const rows = await screen.findAllByRole("listitem");
    expect(within(rows[0]).getByText("In Abrechnung")).toBeVisible();
    expect(within(rows[1]).getByText("Abgegeben")).toBeVisible();
    expect(within(rows[2]).getByText("Abgerechnet")).toBeVisible();
  });

  it("shows adjusted gross duration and rejects incomplete or reversed times", async () => {
    await db.visits.bulkAdd([
      visit("gross", { startTime: "07:15", endTime: "10:45", gross: { netStart: "08:00", netEnd: "10:00", driveMin: 15, prepMin: 30, postMin: 30 } }),
      visit("reversed", { startTime: "10:00", endTime: "09:00" }),
    ]);
    render(<AllVisits cycleId="cycle" onShowPeople={vi.fn()} />);
    const disclosure = (await screen.findByText("· Brutto")).closest("summary")!;
    expect(disclosure).toHaveTextContent("3:30 h");
    const detail = screen.getByText(/Unterricht 08:00–10:00/);
    expect(detail).not.toBeVisible();
    await userEvent.click(disclosure);
    expect(detail).toBeVisible();
    expect(screen.getByText("Dauer: unbekannt")).toBeVisible();
  });

  it("updates when the cycle changes and offers a way back when empty", async () => {
    await db.visits.add(visit("first"));
    const onShowPeople = vi.fn();
    const { rerender } = render(<AllVisits cycleId="cycle" onShowPeople={onShowPeople} />);
    expect(await screen.findByRole("link", { name: /08:00/ })).toHaveAttribute("href", "/besuche/first");

    rerender(<AllVisits cycleId="empty" onShowPeople={onShowPeople} />);
    expect(await screen.findByText("Noch keine Termine in diesem Durchgang.")).toBeVisible();
    expect(screen.queryByRole("link", { name: /08:00/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zu Personen" }));
    expect(onShowPeople).toHaveBeenCalledOnce();
  });
});

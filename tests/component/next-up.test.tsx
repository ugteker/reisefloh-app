import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextUp } from "@/components/cycle/NextUp";
import { db } from "@/lib/db/db";
import type { Visit } from "@/lib/db/types";
import { resolveOneWayMin } from "@/lib/distance/cache";

vi.mock("@/lib/distance/cache", () => ({ resolveOneWayMin: vi.fn().mockResolvedValue(null) }));

const address = { street: "", postcode: "", city: "Dortmund" };
const visit = (n: number): Visit => ({
  id: `visit-${n}`,
  cycleId: "cycle",
  date: `2099-01-${String(n).padStart(2, "0")}`,
  purpose: "Unterrichtsbesuch",
  departure: address,
  destination: address,
  startTime: "08:00",
  endTime: "09:00",
  vehicle: "car",
  distanceSource: "manual",
  passengers: 0,
});

describe("NextUp", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await db.visits.clear();
    await db.students.clear();
    await db.routeCache.clear();
  });

  afterEach(() => cleanup());

  it("shows a non-interactive example until an upcoming visit is planned", async () => {
    render(<NextUp cycleId="cycle" onShowAll={vi.fn()} />);
    const section = await screen.findByRole("region", { name: "Als Nächstes" });
    expect(within(section).getByText("Beispiel")).toBeVisible();
    expect(within(section).getByText(/Noch keine kommenden Besuche geplant/)).toBeVisible();
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
    expect(within(section).queryByRole("link")).not.toBeInTheDocument();

    await db.visits.add(visit(1));
    await waitFor(() => expect(within(section).queryByText("Beispiel")).not.toBeInTheDocument());
    expect(within(section).getByRole("link", { name: /01\.01\./ })).toHaveAttribute("href", "/besuche/visit-1");
  });

  it("shows three visits by default and expands to all future visits via a handle", async () => {
    await db.visits.bulkAdd(Array.from({ length: 8 }, (_, i) => visit(i + 1)));
    const user = userEvent.setup();
    render(<NextUp cycleId="cycle" />);

    const card = within(await screen.findByRole("region", { name: "Als Nächstes" }));
    expect(await card.findAllByRole("listitem")).toHaveLength(3);
    const handle = card.getByRole("button", { name: "5 weitere Termine" });
    expect(handle).toHaveAttribute("aria-expanded", "false");

    await user.click(handle);
    expect(card.getAllByRole("listitem")).toHaveLength(8);
    expect(card.getByRole("link", { name: /08\.01\./ })).toHaveAttribute("href", "/besuche/visit-8");

    await user.click(card.getByRole("button", { name: "Weniger" }));
    expect(card.getAllByRole("listitem")).toHaveLength(3);
  });

  it("shows a single upcoming visit without a handle", async () => {
    await db.visits.add(visit(1));
    render(<NextUp cycleId="cycle" />);

    const section = await screen.findByRole("region", { name: "Als Nächstes" });
    expect(within(section).getAllByRole("listitem")).toHaveLength(1);
    expect(within(section).queryByRole("button", { name: /weitere|Weniger/ })).not.toBeInTheDocument();
  });

  it("only requests travel times for visible visits", async () => {
    await db.visits.bulkAdd(Array.from({ length: 5 }, (_, i) => ({
      ...visit(i + 1),
      departure: { ...address, street: `Start ${i + 1}` },
      destination: { ...address, street: `Ziel ${i + 1}` },
    })));
    const user = userEvent.setup();
    render(<NextUp cycleId="cycle" />);

    const requestedStarts = () => [...new Set(vi.mocked(resolveOneWayMin).mock.calls.map(([from]) => from.street))].sort();
    await waitFor(() => expect(requestedStarts()).toEqual(["Start 1", "Start 2", "Start 3"]));
    await user.click(screen.getByRole("button", { name: "2 weitere Termine" }));
    await waitFor(() => expect(requestedStarts()).toEqual(["Start 1", "Start 2", "Start 3", "Start 4", "Start 5"]));
  });

  it("highlights today's visit and opens the complete overview", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 8, 0));
    try {
      await db.visits.add({ ...visit(1), date: format(new Date(), "yyyy-MM-dd") });
      const onShowAll = vi.fn();
      render(<NextUp cycleId="cycle" onShowAll={onShowAll} />);
      expect(await screen.findByText("Heute")).toBeVisible();
      await userEvent.click(screen.getByRole("button", { name: "Alle Termine" }));
      expect(onShowAll).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides the departure hint once today's visit is over", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 17, 6));
    try {
      await db.visits.add({ ...visit(1), date: format(new Date(), "yyyy-MM-dd"), startTime: "11:45", endTime: "13:30", gross: { netStart: "11:45", netEnd: "12:45", driveMin: 25, prepMin: 30, postMin: 30 } });
      render(<NextUp cycleId="cycle" />);
      expect(await screen.findByTestId("day-over")).toBeInTheDocument();
      expect(screen.queryByTestId("departure")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the duration of every phase when the progress bar is opened", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 10, 30));
    try {
      await db.visits.add({ ...visit(1), date: format(new Date(), "yyyy-MM-dd"), startTime: "09:20", endTime: "12:10", gross: { netStart: "10:00", netEnd: "11:00", driveMin: 25, prepMin: 15, postMin: 45 } });
      render(<NextUp cycleId="cycle" />);
      const bar = within(await screen.findByTestId("day-progress")).getByRole("button", { name: /Unterricht, noch 30 min/ });
      expect(screen.queryByTestId("day-progress-phases")).toBeNull();
      await userEvent.click(bar);
      const phases = within(screen.getByTestId("day-progress-phases"));
      expect(phases.getAllByRole("listitem")).toHaveLength(5);
      expect(phases.getByText("Unterricht").closest("li")).toHaveTextContent("1 h");
      expect(bar).toHaveAttribute("aria-expanded", "true");
    } finally {
      vi.useRealTimers();
    }
  });

  it("announces when to leave for today's visit, including preparation, with the weather", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 5, 0));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ hours: [{ hour: 8, temp: 11.6, rain: 70, code: 61 }] }) });
    vi.stubGlobal("fetch", fetchMock);
    try {
      const place = { ...address, street: "Weg 1", lat: 51.5, lon: 7.4 };
      await db.visits.add({ ...visit(1), date: format(new Date(), "yyyy-MM-dd"), destination: place, gross: { netStart: "08:00", netEnd: "09:00", driveMin: 25, prepMin: 30, postMin: 0 }, startTime: "07:05" });
      render(<NextUp cycleId="cycle" />);
      const box = within(await screen.findByTestId("departure"));
      expect(box.getByText("Heute losfahren um 07:05")).toBeVisible();
      expect(box.getByText(/25 min Fahrt \+ 30 min Vorbereitung/)).toBeVisible();
      expect(await box.findByText(/Regen, 12 °C · 70 % Regen/)).toBeVisible();
      expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/weather?lat=51.5&lon=7.4&date="));
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("shows no departure box for visits further away", async () => {
    await db.visits.add(visit(1));
    render(<NextUp cycleId="cycle" />);
    await screen.findByRole("region", { name: "Als Nächstes" });
    expect(screen.queryByTestId("departure")).not.toBeInTheDocument();
  });
});

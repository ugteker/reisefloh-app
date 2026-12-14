import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { subMonths, format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DeadlineBanner } from "@/components/cycle/DeadlineBanner";
import { db } from "@/lib/db/db";
import type { Visit } from "@/lib/db/types";

const address = { street: "", postcode: "", city: "Dortmund" };
const old = (id: string, monthsAgo: number): Visit => ({
  id, cycleId: "cycle", date: format(subMonths(new Date(), monthsAgo), "yyyy-MM-dd"), purpose: "Unterrichtsbesuch",
  departure: address, destination: address, startTime: "08:00", endTime: "09:00", vehicle: "car", distanceSource: "manual", passengers: 0,
});

describe("DeadlineBanner", () => {
  beforeEach(async () => { localStorage.clear(); await db.visits.clear(); });
  afterEach(() => cleanup());

  it("can be dismissed and returns when another visit becomes due", async () => {
    await db.visits.add(old("a", 7));
    render(<DeadlineBanner cycleId="cycle" dismissible />);
    await userEvent.click(await screen.findByRole("button", { name: "Hinweis ausblenden" }));
    expect(screen.queryByText(/Fristablauf/)).not.toBeInTheDocument();

    cleanup();
    render(<DeadlineBanner cycleId="cycle" dismissible />);
    await waitFor(() => expect(localStorage.getItem("deadline-banner-dismissed:cycle")).not.toBeNull());
    expect(screen.queryByText(/Fristablauf/)).not.toBeInTheDocument();

    await db.visits.add(old("b", 8));
    cleanup();
    render(<DeadlineBanner cycleId="cycle" dismissible />);
    expect(await screen.findByText(/2 Besuche nach Fristablauf/)).toBeVisible();
  });

  it("has no close button by default", async () => {
    await db.visits.add(old("a", 7));
    render(<DeadlineBanner cycleId="cycle" />);
    expect(await screen.findByText(/Fristablauf/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Hinweis ausblenden" })).not.toBeInTheDocument();
  });
});

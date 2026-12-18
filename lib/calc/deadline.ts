import { addMonths, differenceInCalendarDays, format, parseISO } from "date-fns";
import type { Visit } from "@/lib/db/types";
import { isClaimed } from "./calc";

export const DEADLINE_MONTHS = 6;
export const WARN_DAYS = 30;

export type DeadlineState = "excluded" | "paid" | "settled" | "overdue" | "soon" | "ok";

export const deadlineOf = (date: string) => format(addMonths(parseISO(date), DEADLINE_MONTHS), "yyyy-MM-dd");

/** Days until the claim deadline of a visit (negative = overdue). */
export const daysLeft = (date: string, today = new Date()) => differenceInCalendarDays(parseISO(deadlineOf(date)), today);

export function deadlineState(v: Pick<Visit, "date" | "settledAt" | "paidAt" | "excluded">, today = new Date()): DeadlineState {
  if (v.excluded) return "excluded";
  if (v.paidAt) return "paid";
  if (v.settledAt) return "settled";
  const d = daysLeft(v.date, today);
  return d < 0 ? "overdue" : d <= WARN_DAYS ? "soon" : "ok";
}

/** Carried-out, not yet settled visits whose deadline is overdue or within the warning window, oldest first. */
export function dueVisits<T extends Pick<Visit, "date" | "startTime" | "settledAt" | "paidAt" | "excluded"> & { endTime?: string }>(visits: T[], today = new Date()) {
  return visits
    .filter((v) => isClaimed(v, today) && ["overdue", "soon"].includes(deadlineState(v, today)))
    .sort((a, b) => a.date.localeCompare(b.date));
}
